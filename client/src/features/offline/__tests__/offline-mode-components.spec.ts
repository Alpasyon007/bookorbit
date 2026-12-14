import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { defineComponent, h, ref } from 'vue'
import type { OfflineDownloadRecord } from '../lib/offline-records'

const mocks = vi.hoisted(() => ({
  push: vi.fn<(to: unknown) => void>(),
  retry: vi.fn<() => Promise<void>>(),
  route: { name: 'dashboard', meta: {} as Record<string, unknown> },
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push }),
  useRoute: () => mocks.route,
  RouterLink: defineComponent({
    props: { to: { type: [String, Object], required: true } },
    setup(props, { slots }) {
      return () => h('a', { 'data-to': JSON.stringify(props.to) }, slots.default?.())
    },
  }),
}))

const offline = ref(false)
const isApp = { value: true }
const records = ref<OfflineDownloadRecord[]>([])

vi.mock('../composables/useOfflineMode', () => ({
  useOfflineMode: () => ({
    offline,
    isApp: isApp.value,
    retry: mocks.retry,
    routeWorksOffline: (route: { meta: Record<string, unknown> }) => route.meta.offlineCapable === true,
  }),
}))
vi.mock('../composables/useOfflineSync', () => ({ useOfflineSync: () => ({ pendingCount: ref(2) }) }))
vi.mock('../composables/useOfflineDownloads', () => ({ useOfflineDownloads: () => ({ records, loaded: ref(true) }) }))
vi.mock('../composables/useOfflineCover', () => ({ useOfflineCover: () => ref(null) }))

import OfflineBanner from '../components/OfflineBanner.vue'
import OfflineHomeSection from '../components/OfflineHomeSection.vue'
import OfflineLibrary from '../components/OfflineLibrary.vue'
import OfflinePageGate from '../components/OfflinePageGate.vue'

const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: {} } })

function record(id: string, overrides: Partial<OfflineDownloadRecord> = {}): OfflineDownloadRecord {
  return {
    id,
    userId: 7,
    bookId: Number(id.split(':')[0]),
    fileId: Number(id.split(':')[1]),
    format: 'epub',
    kind: 'ebook',
    title: id,
    authors: [],
    seriesName: null,
    coverUrl: null,
    pageSource: null,
    pageCount: null,
    urls: [],
    bytesDone: 1,
    bytesTotal: 1,
    itemsDone: 1,
    itemsTotal: 1,
    status: 'complete',
    failure: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const Page = defineComponent({ render: () => h('p', { 'data-test': 'page' }, 'page') })

function mountGate() {
  return mount(OfflinePageGate, { slots: { default: () => h(Page) }, global: { plugins: [i18n] } })
}

describe('offline app mode', () => {
  beforeEach(() => {
    offline.value = false
    isApp.value = true
    records.value = []
    mocks.route = { name: 'dashboard', meta: {} }
    vi.clearAllMocks()
  })

  it('shows a page that needs the server only while the server answers', async () => {
    const wrapper = mountGate()
    expect(wrapper.find('[data-test="page"]').exists()).toBe(true)

    offline.value = true
    await flushPromises()
    expect(wrapper.find('[data-test="page"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('bookorbitpp.offline.mode.unavailableTitle')

    await wrapper.get('[data-test="offline-unavailable"] button').trigger('click')
    expect(mocks.push).toHaveBeenCalledWith({ name: 'offline-downloads' })
  })

  it('stands in for Home with the downloaded books while offline', async () => {
    offline.value = true
    mocks.route = { name: 'dashboard', meta: { offlineFallback: 'home' } }
    records.value = [record('1:1', { progress: 30, lastReadAt: '2026-02-01T00:00:00.000Z' })]
    const wrapper = mountGate()
    await vi.waitFor(() => expect(wrapper.find('[data-test="offline-home-view"]').exists()).toBe(true))

    expect(wrapper.find('[data-test="offline-home"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="offline-library"]').exists()).toBe(true)
    expect(wrapper.find('[data-test="page"]').exists()).toBe(false)
  })

  it('keeps offline-capable pages, and every page in a browser', () => {
    offline.value = true
    mocks.route = { name: 'offline-downloads', meta: { offlineCapable: true } }
    expect(mountGate().find('[data-test="page"]').exists()).toBe(true)

    mocks.route = { name: 'dashboard', meta: {} }
    isApp.value = false
    expect(mountGate().find('[data-test="page"]').exists()).toBe(true)
  })

  it('shows the offline banner with waiting changes and a retry', async () => {
    const wrapper = mount(OfflineBanner, { global: { plugins: [i18n] } })
    expect(wrapper.find('[data-test="offline-banner"]').exists()).toBe(false)

    offline.value = true
    await flushPromises()
    expect(wrapper.text()).toContain('bookorbitpp.offline.mode.banner')
    expect(wrapper.text()).toContain('bookorbitpp.offline.sync.pending')

    await wrapper.get('button[aria-label="bookorbitpp.offline.mode.retry"]').trigger('click')
    expect(mocks.retry).toHaveBeenCalledOnce()
  })

  it('continues the downloaded books being read on Home, most recent first', () => {
    records.value = [
      record('1:1', { progress: 20, lastReadAt: '2026-02-01T00:00:00.000Z' }),
      record('2:2', { progress: 60, lastReadAt: '2026-03-01T00:00:00.000Z' }),
      record('3:3'),
    ]
    const wrapper = mount(OfflineHomeSection, { global: { plugins: [i18n] } })

    expect(wrapper.text()).toContain('bookorbitpp.offline.home.continue')
    const links = wrapper.findAll('li a').map((link) => JSON.parse(link.attributes('data-to')!).params.bookId)
    expect(links).toEqual([2, 1])
  })

  it('renders nothing on Home while nothing is downloaded', () => {
    const wrapper = mount(OfflineHomeSection, { global: { plugins: [i18n] } })

    expect(wrapper.find('[data-test="offline-home"]').exists()).toBe(false)
  })

  it('searches the downloaded library offline', async () => {
    records.value = [record('1:1', { title: 'Dune' }), record('2:2', { title: 'Emma' }), record('3:3', { title: 'Arriving', status: 'downloading' })]
    const wrapper = mount(OfflineLibrary, { global: { plugins: [i18n] } })
    expect(wrapper.findAll('li')).toHaveLength(2)

    await wrapper.get('[data-test="offline-library-search"]').setValue('emm')

    expect(wrapper.findAll('li')).toHaveLength(1)
    expect(wrapper.text()).toContain('Emma')
  })
})
