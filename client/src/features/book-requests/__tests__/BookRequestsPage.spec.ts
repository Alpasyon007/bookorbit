import { defineComponent, h, onMounted, onUnmounted } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'vue-sonner'
import type { BookRequestBulkResult, BookRequestItem, RequestResearchPayload } from '@bookorbit/types'

const state = vi.hoisted(() => ({
  canManage: false,
  fetchRequests: vi.fn<() => Promise<void>>(),
  focusSearch: vi.fn<() => void>(),
  mounts: 0,
  unmounts: 0,
}))
const patch = await vi.hoisted(async () => {
  const { ref, shallowRef } = await import('vue')
  const { DEFAULT_CUSTOM_PATCH_POLICY, DEFAULT_CUSTOM_PATCH_PREFERENCES } = await import('@bookorbit/types')
  return {
    preferences: shallowRef(DEFAULT_CUSTOM_PATCH_PREFERENCES),
    policy: shallowRef(DEFAULT_CUSTOM_PATCH_POLICY),
    defaults: DEFAULT_CUSTOM_PATCH_PREFERENCES,
    defaultPolicy: DEFAULT_CUSTOM_PATCH_POLICY,
    loaded: ref(true),
    loadFailed: ref(false),
    panelActive: ref(false),
    report: ref({ progress: '', error: '' }),
  }
})
vi.mock('@/features/custom-patches/composables/useCustomPatchSettings', () => ({ useCustomPatchSettings: () => patch }))
/** What both lists hold, and the one batch call the search-again cases follow. Empty for the tab cases. */
const lists = await vi.hoisted(async () => {
  const { ref } = await import('vue')
  return {
    items: ref<BookRequestItem[]>([]),
    researchMany: vi.fn<(ids: number[], payload: RequestResearchPayload) => Promise<BookRequestBulkResult | null>>(),
  }
})
vi.mock('@/features/auth/composables/usePermissions', async () => {
  const { Permission } = await import('@bookorbit/types')
  return { usePermissions: () => ({ hasPermission: (permission: string) => permission === Permission.ManageBookRequests && state.canManage }) }
})
vi.mock('@/features/auth/composables/useAuth', async () => {
  const { ref } = await import('vue')
  return { useAuth: () => ({ user: ref({ id: 7 }) }) }
})
vi.mock('../composables/useBookRequests', async () => {
  const { ref } = await import('vue')
  const nothing = vi.fn<() => Promise<null>>(async () => null)
  return {
    REQUEST_PAGE_SIZE: 20,
    useBookRequests: () => ({
      items: lists.items,
      total: ref(0),
      initialized: ref(true),
      loading: ref(false),
      error: ref(null),
      viewCounts: ref({ awaitingManualPick: 0 }),
      viewCountsLoaded: ref(false),
      requesterOptions: ref([]),
      applyState: vi.fn<() => void>(),
      fetchRequests: state.fetchRequests,
      fetchViewCounts: nothing,
      fetchRequesterOptions: nothing,
      fetchSelection: nothing,
      replaceItem: vi.fn<() => void>(),
      dropItem: vi.fn<() => void>(),
    }),
    useBookRequestActions: () => ({
      pendingIds: ref(new Set<number>()),
      bulkPending: ref(false),
      lastReason: ref(null),
      researchMany: lists.researchMany,
    }),
  }
})
vi.mock('../composables/useBookRequestProgress', async () => {
  const { ref } = await import('vue')
  return {
    useBookRequestProgress: () => ({ progressByRequest: ref({}), onRequestsChanged: vi.fn<() => void>(), pruneSettledProgress: vi.fn<() => void>() }),
  }
})
vi.mock('../composables/useBookRequestSummary', async () => {
  const { ref } = await import('vue')
  const nothing = vi.fn<() => Promise<undefined>>(async () => undefined)
  return { useBookRequestSummary: () => ({ summary: ref(null), fetchSummary: nothing, refreshSummary: nothing }) }
})
vi.mock('../composables/useRequestSourceStatus', async () => {
  const { ref } = await import('vue')
  return {
    useRequestSourceStatus: () => ({
      noSourcesEnabled: ref(false),
      noSourcesConfigured: ref(false),
      fetchSourceStatus: vi.fn<() => Promise<undefined>>(async () => undefined),
    }),
  }
})
import BookRequestsPage from '../BookRequestsPage.vue'
import RequestListTable from '../components/RequestListTable.vue'
import RequestResearchDialog from '../components/RequestResearchDialog.vue'
import RequestSelectionStrip from '../components/RequestSelectionStrip.vue'
import { rowSelectionHalves } from '../requestSelection'

const SearchPanel = defineComponent({
  name: 'RequestSearchPanel',
  props: { seriesSearchEnabled: Boolean },
  emits: ['submitted', 'seriesSearch'],
  setup: () => () => h('div', { 'data-test': 'search-panel' }),
})
const SeriesPanel = defineComponent({
  name: 'SeriesRequestPanel',
  props: { seed: { type: Object, required: true }, onAcknowledged: { type: Function, required: true } },
  setup(props, { expose }) {
    onMounted(() => state.mounts++)
    onUnmounted(() => state.unmounts++)
    expose({ focusSearch: state.focusSearch, active: patch.panelActive, report: patch.report })
    return () => h('div', { 'data-test': 'series-panel' }, `${props.seed.name}#${props.seed.sequence}`)
  },
})

async function open(path: string) {
  const blank = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/requests',
        name: 'book-requests',
        component: blank,
        children: [
          { path: ':id', name: 'book-request-detail', component: blank },
          { path: ':id/releases', name: 'book-request-releases', component: blank },
        ],
      },
    ],
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(BookRequestsPage, {
    shallow: true,
    global: { plugins: [router], stubs: { RequestSearchPanel: SearchPanel, SeriesRequestPanel: SeriesPanel } },
  })
  await flushPromises()
  const tabs = () => wrapper.findAll('[role="tab"]').map((tab) => tab.attributes('id')!.replace('requests-tab-', ''))
  const tab = () => router.currentRoute.value.query.tab
  const select = async (name: string) => {
    await wrapper.get(`#requests-tab-${name}`).trigger('click')
    await flushPromises()
  }
  const seriesSection = () => wrapper.find<HTMLElement>('#requests-panel-series')
  return { wrapper, router, tabs, tab, select, seriesSection }
}

beforeEach(() => {
  state.canManage = false
  state.fetchRequests.mockReset().mockResolvedValue()
  state.focusSearch.mockReset()
  state.mounts = 0
  state.unmounts = 0
  patch.preferences.value = patch.defaults
  patch.policy.value = patch.defaultPolicy
  patch.loaded.value = true
  patch.loadFailed.value = false
  patch.panelActive.value = false
  patch.report.value = { progress: '', error: '' }
  lists.items.value = []
  lists.researchMany.mockReset()
})

describe('requests page tabs', () => {
  it('puts the series tab between the book search and the lists', async () => {
    const { wrapper, tabs } = await open('/requests')
    expect(tabs()).toEqual(['search', 'series', 'mine'])
    expect(wrapper.get('#requests-tab-series').text()).toContain('Request a series')
    expect(wrapper.get('#requests-tab-series').text()).toContain('Series')
    wrapper.unmount()
  })

  it('adds the all requests tab last for someone who manages requests', async () => {
    state.canManage = true
    const { wrapper, tabs } = await open('/requests')
    expect(tabs()).toEqual(['search', 'series', 'mine', 'all'])
    wrapper.unmount()
  })

  it('draws no series tab and mounts no panel until the settings say the feature is on', async () => {
    patch.loaded.value = false
    const { wrapper, tabs, seriesSection } = await open('/requests')
    expect(tabs()).toEqual(['search', 'mine'])
    expect(seriesSection().exists()).toBe(false)

    patch.loaded.value = true
    await flushPromises()
    expect(tabs()).toEqual(['search', 'series', 'mine'])
    expect(state.mounts).toBe(0)
    wrapper.unmount()
  })

  it('keeps a hard load of the series tab while the settings are still on their way', async () => {
    patch.loaded.value = false
    const { wrapper, tabs, tab, seriesSection } = await open('/requests?tab=series')
    expect(tab()).toBe('series')
    expect(tabs()).toEqual(['search', 'series', 'mine'])
    expect(seriesSection().get('[role="status"]').text()).toBe('Loading...')

    patch.loaded.value = true
    await flushPromises()
    expect(tab()).toBe('series')
    expect(seriesSection().find('[role="status"]').exists()).toBe(false)
    expect(seriesSection().find('[data-test="series-panel"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('sends a hard load of the series tab back to the book search once the settings say it is off', async () => {
    patch.loaded.value = false
    patch.policy.value = { ...patch.defaultPolicy, seriesRequestsEnabled: false }
    const { wrapper, tabs, tab } = await open('/requests?tab=series')
    expect(tab()).toBe('series')

    patch.loaded.value = true
    await flushPromises()
    expect(tab()).toBe('search')
    expect(tabs()).toEqual(['search', 'mine'])
    expect(wrapper.find('[data-test="search-panel"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('treats the series tab as a form, not a list', async () => {
    const { wrapper, select } = await open('/requests?tab=series')
    expect(state.fetchRequests).not.toHaveBeenCalled()
    expect(wrapper.findAll('[role="tabpanel"]').map((panel) => panel.attributes('id'))).toEqual(['requests-panel-series'])

    await select('mine')
    expect(state.fetchRequests).toHaveBeenCalledOnce()
    expect(wrapper.find('#requests-panel-mine').exists()).toBe(true)
    wrapper.unmount()
  })

  it('opens the series tab on a search handed over from a book result and focuses it', async () => {
    const { wrapper, router, tab, seriesSection } = await open('/requests?tab=search&library=3&q=left+over')
    expect(seriesSection().exists()).toBe(false)

    wrapper.findComponent(SearchPanel).vm.$emit('seriesSearch', 'Dune')
    await flushPromises()

    expect(tab()).toBe('series')
    expect(router.currentRoute.value.query).toEqual({ tab: 'series', library: '3' })
    expect(wrapper.find('[data-test="search-panel"]').exists()).toBe(false)
    expect(seriesSection().get('[data-test="series-panel"]').text()).toBe('Dune#1')
    expect(seriesSection().element.style.display).toBe('')
    expect(state.focusSearch).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('ignores a handed over search while series requests are off', async () => {
    patch.preferences.value = { ...patch.defaults, seriesRequests: { ...patch.defaults.seriesRequests, enabled: false } }
    const { wrapper, tab, seriesSection } = await open('/requests')

    wrapper.findComponent(SearchPanel).vm.$emit('seriesSearch', 'Dune')
    await flushPromises()

    expect(tab()).toBe('search')
    expect(seriesSection().exists()).toBe(false)
    expect(state.focusSearch).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps one series panel alive across tab switches', async () => {
    const { wrapper, select, seriesSection } = await open('/requests?tab=series')
    expect(state.mounts).toBe(1)

    await select('mine')
    expect(seriesSection().exists()).toBe(true)
    expect(seriesSection().element.style.display).toBe('none')

    await select('search')
    await select('series')
    expect(seriesSection().element.style.display).toBe('')
    expect(state.mounts).toBe(1)
    expect(state.unmounts).toBe(0)
    wrapper.unmount()
  })

  it('keeps the tab and its panel while a batch outlives the feature being switched off', async () => {
    const { wrapper, tabs, tab, select } = await open('/requests?tab=series')
    patch.panelActive.value = true
    patch.policy.value = { ...patch.defaultPolicy, seriesRequestsEnabled: false }
    await flushPromises()
    expect(tab()).toBe('series')
    expect(tabs()).toEqual(['search', 'series', 'mine'])

    await select('mine')
    expect(tabs()).toEqual(['search', 'series', 'mine'])
    await select('series')
    expect(tab()).toBe('series')

    patch.panelActive.value = false
    await flushPromises()
    expect(tab()).toBe('search')
    expect(tabs()).toEqual(['search', 'mine'])
    wrapper.unmount()
  })
})

describe('requests page search again', () => {
  const VIEWER = 7

  function row(overrides: Partial<BookRequestItem> = {}): BookRequestItem {
    return {
      id: 5,
      title: 'Dune',
      userId: 3,
      mediaKind: 'ebook',
      status: 'approved',
      dismissed: false,
      download: null,
      fulfillerUserId: null,
      subscribers: [],
      companion: null,
      targetLibraryId: 1,
      ...overrides,
    } as BookRequestItem
  }

  async function openList(rows: BookRequestItem[]) {
    state.canManage = true
    lists.items.value = rows
    const page = await open('/requests?tab=mine')
    const table = page.wrapper.findComponent(RequestListTable)
    const strip = page.wrapper.findComponent(RequestSelectionStrip)
    const dialog = page.wrapper.findComponent(RequestResearchDialog)
    return { ...page, table, strip, dialog }
  }

  it('asks before searching again from a row menu, then sends what the form answered', async () => {
    const success = vi.spyOn(toast, 'success')
    const approved = row()
    lists.researchMany.mockResolvedValue({ updated: [row({ status: 'searching' })], failed: [] })
    const { wrapper, table, dialog } = await openList([approved])
    expect(dialog.props('open')).toBe(false)

    table.vm.$emit('act', { action: 'research', halves: rowSelectionHalves(approved, VIEWER) })
    await flushPromises()

    expect(lists.researchMany).not.toHaveBeenCalled()
    expect(dialog.props()).toMatchObject({ open: true, count: 1, mediaKinds: ['ebook'] })

    dialog.vm.$emit('confirm', { minScore: 60 })
    await flushPromises()

    expect(lists.researchMany).toHaveBeenCalledExactlyOnceWith([5], { minScore: 60 })
    expect(dialog.props('open')).toBe(false)
    expect(success).toHaveBeenCalledExactlyOnceWith('Searching again')
    success.mockRestore()
    wrapper.unmount()
  })

  it('searches nothing when the form is left', async () => {
    const approved = row()
    const { wrapper, table, dialog } = await openList([approved])

    table.vm.$emit('act', { action: 'research', halves: rowSelectionHalves(approved, VIEWER) })
    await flushPromises()
    dialog.vm.$emit('cancel')
    await flushPromises()

    expect(dialog.props('open')).toBe(false)
    expect(lists.researchMany).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('sends a selection through the same form, only the requests it reaches, and keeps what failed ticked', async () => {
    const rows = [row({ id: 5 }), row({ id: 6, status: 'failed', mediaKind: 'audiobook' }), row({ id: 8, status: 'searching' })]
    lists.researchMany.mockResolvedValue({
      updated: [row({ id: 5, status: 'searching' })],
      failed: [{ id: 6, title: 'Dune', reason: 'Too many searches are already waiting.', errorCode: null, errorMeta: null }],
    })
    const { wrapper, table, strip, dialog } = await openList(rows)

    for (const item of rows) table.vm.$emit('toggleSelect', item)
    await flushPromises()
    expect(strip.props('actions')).toContainEqual({ action: 'research', rows: 2 })

    strip.vm.$emit('run', 'research')
    await flushPromises()
    expect(lists.researchMany).not.toHaveBeenCalled()
    expect(dialog.props()).toMatchObject({ open: true, count: 2, mediaKinds: ['ebook', 'audiobook'] })

    dialog.vm.$emit('confirm', { ignoreProfile: true })
    await flushPromises()

    expect(lists.researchMany).toHaveBeenCalledExactlyOnceWith([5, 6], { ignoreProfile: true })
    expect(dialog.props('open')).toBe(false)
    expect(wrapper.get('#requests-panel-mine [role="status"]').text()).toContain('Searching again for 1 of 2. The 1 left is still selected.')
    expect(strip.props('selectedCount')).toBe(1)
    wrapper.unmount()
  })
})

describe('requests page tab strip', () => {
  /** The inactive tabs are out of the tab order, so without these keys a keyboard never reaches the series tab. */
  it('moves between tabs with the arrow keys, Home and End', async () => {
    const { wrapper, tab } = await open('/requests')
    const press = async (name: string, key: string) => {
      await wrapper.get(`#requests-tab-${name}`).trigger('keydown', { key })
      await flushPromises()
    }

    await press('search', 'ArrowRight')
    expect(tab()).toBe('series')
    await press('series', 'End')
    expect(tab()).toBe('mine')
    await press('mine', 'ArrowRight')
    expect(tab()).toBe('search')
    await press('search', 'Home')
    await press('search', 'Enter')
    expect(tab()).toBe('search')
    wrapper.unmount()
  })

  it('keeps the series button drawn after leaving the tab while the settings are still loading', async () => {
    patch.loaded.value = false
    const { wrapper, tabs, select } = await open('/requests?tab=series')

    await select('mine')
    expect(tabs()).toEqual(['search', 'series', 'mine'])

    patch.policy.value = { ...patch.defaultPolicy, seriesRequestsEnabled: false }
    patch.loaded.value = true
    await flushPromises()
    expect(tabs()).toEqual(['search', 'mine'])
    wrapper.unmount()
  })
})

describe('a series batch that ends while its tab is hidden', () => {
  async function finishHidden(report: { progress: string; error: string }) {
    const page = await open('/requests?tab=series')
    await page.select('mine')
    patch.report.value = report
    ;(page.wrapper.findComponent(SeriesPanel).props('onAcknowledged') as () => void)()
    await flushPromises()
    return page
  }

  it('says so, with what the batch reported', async () => {
    const success = vi.spyOn(toast, 'success').mockImplementation(() => '')
    const { wrapper } = await finishHidden({ progress: 'Created 3 requests', error: '' })

    expect(success).toHaveBeenCalledExactlyOnceWith('Series requests finished', { description: 'Created 3 requests' })
    success.mockRestore()
    wrapper.unmount()
  })

  it('says it stopped early when the batch left an error', async () => {
    const failure = vi.spyOn(toast, 'error').mockImplementation(() => '')
    const { wrapper } = await finishHidden({ progress: 'Created 1 request', error: 'The series is only partially processed' })

    expect(failure).toHaveBeenCalledExactlyOnceWith('Series requests stopped early', { description: 'The series is only partially processed' })
    failure.mockRestore()
    wrapper.unmount()
  })

  it('says nothing while the panel is the tab on screen', async () => {
    const success = vi.spyOn(toast, 'success').mockImplementation(() => '')
    const { wrapper } = await open('/requests?tab=series')
    patch.report.value = { progress: 'Created 3 requests', error: '' }
    ;(wrapper.findComponent(SeriesPanel).props('onAcknowledged') as () => void)()
    await flushPromises()

    expect(success).not.toHaveBeenCalled()
    success.mockRestore()
    wrapper.unmount()
  })
})
