import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { MetadataProviderKey } from '@bookorbit/types'
import type { BookRequestLibrarySetup, MetadataCandidate } from '@bookorbit/types'
import type { Ref } from 'vue'

/**
 * BookOrbit++: the phone layout the app shows. The form behind it is the real one, because the cases
 * here are about what that form decides reaching the app: its fields behind Options, and the format a
 * library brings with it reaching a barcode scan.
 */
const state = vi.hoisted(() => ({
  api: vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(),
  search: vi.fn<(params: unknown) => Promise<void>>().mockResolvedValue(undefined),
  replace: vi.fn<(to: unknown) => void>(),
  routeQuery: {} as Record<string, string>,
  libraries: [] as { id: number; name: string; folders: { id: number; path: string }[] }[],
  setups: [] as BookRequestLibrarySetup[],
  results: null as unknown as Ref<MetadataCandidate[]>,
}))

vi.mock('@/features/app-shell/composables/useAppShell', () => ({ isAppShellActive: () => true }))
vi.mock('@/lib/api', () => ({ api: state.api }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn<() => void>(), error: vi.fn<() => void>() } }))
vi.mock('@/features/auth/composables/usePermissions', () => ({ usePermissions: () => ({ hasPermission: () => false }) }))
vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: { value: { id: 7 } } }) }))
vi.mock('@/features/library/composables/useLibraries', async () => {
  const { ref } = await import('vue')
  return { useLibraries: () => ({ libraries: ref(state.libraries), fetchLibraries: () => Promise.resolve() }) }
})
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ push: vi.fn<() => Promise<void>>(), replace: state.replace }),
  useRoute: () => ({ query: state.routeQuery }),
}))
vi.mock('@/features/book/composables/useMetadataSearch', async () => {
  const { ref } = await import('vue')
  state.results = ref([])
  return {
    useMetadataSearch: () => ({
      filteredResults: state.results,
      coverProviderOrder: ref([]),
      audioCoverProviderOrder: ref([]),
      resultProviderOrder: ref([]),
      interruptedProviders: ref([]),
      isStreaming: ref(false),
      hasSearched: ref(true),
      providers: ref([]),
      loadProviders: () => Promise.resolve(),
      search: state.search,
      searchFresh: () => Promise.resolve(),
      cacheSummary: ref({ cachedCount: 0, staleCount: 0, oldestFetchedAt: null }),
    }),
  }
})
vi.mock('@/features/camera-scan/components/LiveBarcodeCamera.vue', () => ({
  default: { name: 'LiveBarcodeCamera', emits: ['detected'], template: '<div />' },
}))

import RequestSearchPanel from '../components/RequestSearchPanel.vue'
import { resetRequestPreferences } from '../composables/useRequestDestinationDefault'

const BOOKS = { id: 4, name: 'Books', folders: [{ id: 40, path: '/books' }] }
const AUDIOBOOKS = { id: 5, name: 'Audiobooks', folders: [{ id: 50, path: '/audio' }] }
const DUNE = {
  provider: MetadataProviderKey.HARDCOVER,
  providerId: 'dune',
  title: 'Dune',
  authors: ['Frank Herbert'],
  narrators: ['Simon Vance'],
} as MetadataCandidate

async function render() {
  const wrapper = mount(RequestSearchPanel, { attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await flushPromises()
  return wrapper
}

type Panel = Awaited<ReturnType<typeof render>>

function button(wrapper: Panel, text: string) {
  return wrapper.findAll('button').find((candidate) => candidate.text() === text)!
}

async function scan(wrapper: Panel, isbn: string) {
  await wrapper.get('[data-testid="request-scan-barcode"]').trigger('click')
  await flushPromises()
  wrapper.getComponent({ name: 'LiveBarcodeCamera' }).vm.$emit('detected', isbn)
  await flushPromises()
}

beforeEach(() => {
  resetRequestPreferences()
  state.api.mockReset().mockImplementation(async (input, init) => {
    if (input === '/api/v1/user-preferences/book-requests') return Response.json({ settings: { librarySetups: state.setups } })
    if (input === '/api/v1/book-requests' && init?.method === 'POST') {
      return Response.json({ request: { id: 9, userId: 7, status: 'pending', mediaKind: 'audiobook', narrator: 'Simon Vance' }, subscribed: false })
    }
    if (input.endsWith('/availability')) {
      const { items } = JSON.parse(String(init?.body)) as { items: unknown[] }
      return Response.json(items.map(() => ({ ownedBookId: null, existingRequestId: null, existingRequestStatus: null, alreadySubscribed: false })))
    }
    return Response.json({})
  })
  state.search.mockClear()
  state.replace.mockClear()
  state.routeQuery = {}
  state.libraries = [BOOKS, AUDIOBOOKS]
  state.setups = []
  state.results.value = []
})

describe('RequestSearchPanel in the app', () => {
  it('keeps the destination, the language and the narrator behind Options, and offers all three there', async () => {
    const wrapper = await render()
    await button(wrapper, 'Audiobook').trigger('click')
    expect(wrapper.find('#request-library').exists()).toBe(false)
    expect(wrapper.get('#request-language').isVisible()).toBe(false)
    expect(wrapper.get('[data-testid="request-narrator"]').isVisible()).toBe(false)

    await button(wrapper, 'Options').trigger('click')
    expect(wrapper.get('#request-library').isVisible()).toBe(true)
    expect(wrapper.get('#request-language').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="request-narrator"]').isVisible()).toBe(true)
  })

  it('offers the library of each half of a pair there too', async () => {
    const wrapper = await render()
    await button(wrapper, 'Both').trigger('click')
    expect(wrapper.find('#request-audio-library').exists()).toBe(false)

    await button(wrapper, 'Options').trigger('click')
    expect(wrapper.find('#request-library').exists()).toBe(true)
    expect(wrapper.find('#request-audio-library').exists()).toBe(true)
  })

  it('names the narrator on the closed Options button and sends it with the request', async () => {
    state.results.value = [DUNE]
    const wrapper = await render()
    await button(wrapper, 'Audiobook').trigger('click')
    await button(wrapper, 'Options').trigger('click')
    await wrapper.get('[data-testid="request-narrator"]').setValue('Simon Vance')
    await button(wrapper, 'Fewer options').trigger('click')
    expect(wrapper.get('[aria-controls="request-more-options"]').text()).toContain('Simon Vance')

    await button(wrapper, 'Request').trigger('click')
    await flushPromises()
    const sent = state.api.mock.calls.find(([input, init]) => input === '/api/v1/book-requests' && init?.method === 'POST')
    expect(JSON.parse(String(sent?.[1]?.body))).toMatchObject({ title: 'Dune', mediaKind: 'audiobook', narrator: 'Simon Vance' })
  })

  it('looks a scanned ISBN up again when the chosen library brings another format', async () => {
    state.setups = [{ libraryId: AUDIOBOOKS.id, media: 'audiobook' }]
    const wrapper = await render()
    await scan(wrapper, '9780441172719')
    expect(state.search).toHaveBeenLastCalledWith({ isbn: '9780441172719', mediaKind: 'ebook' })

    await button(wrapper, 'Options').trigger('click')
    await wrapper.get('#request-library').setValue(String(AUDIOBOOKS.id))
    expect(state.search).toHaveBeenCalledTimes(2)
    expect(state.search).toHaveBeenLastCalledWith({ isbn: '9780441172719', mediaKind: 'audiobook' })
  })

  it("searches for a book a camera scan handed over in the format of the library's setup", async () => {
    state.libraries = [AUDIOBOOKS]
    state.setups = [{ libraryId: AUDIOBOOKS.id, media: 'audiobook' }]
    state.routeQuery = { tab: 'search', requestTitle: 'Dune', requestAuthor: 'Frank Herbert' }
    await render()

    expect(state.search).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: 'Dune', author: 'Frank Herbert', mediaKind: 'audiobook' }))
    expect(state.replace).toHaveBeenCalledWith({ query: { tab: 'search' } })
  })
})
