import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { mount, RouterLinkStub } from '@vue/test-utils'
import type { VisionScanBook, VisualMatch } from '@bookorbit/types'
import ShelfScanView from './ShelfScanView.vue'

type AnyFn = (...args: unknown[]) => unknown

const state = vi.hoisted(() => ({ canRequest: true, photoScansOff: false }))

const owned: VisionScanBook = {
  id: '0',
  title: 'Dune',
  author: 'Frank Herbert',
  box: { x: 0.1, y: 0.1, width: 0.1, height: 0.8 },
  matches: [
    {
      book: { id: 11, title: 'Dune', authors: ['Frank Herbert'], hasCover: false, coverVersion: '' },
      confidence: 0.9,
      matchedBy: 'text',
      highlightCount: 0,
    } as unknown as VisualMatch,
  ],
}
const missing: VisionScanBook = { id: '1', title: 'Solaris', author: 'Stanisław Lem', box: null, matches: [] }
const books = ref<VisionScanBook[]>([owned, missing])

vi.mock('../composables/useShelfScan', () => ({
  useShelfScan: () => ({
    phase: ref('done'),
    failure: ref(null),
    previewUrl: ref('blob:shelf'),
    books,
    owned: computed(() => books.value.filter((book) => book.matches.length > 0)),
    missing: computed(() => books.value.filter((book) => book.matches.length === 0)),
    scan: vi.fn<AnyFn>(),
    reset: vi.fn<AnyFn>(),
  }),
}))
vi.mock('../composables/useScanCapabilities', () => ({
  useScanCapabilities: () => ({
    photoScansOff: computed(() => state.photoScansOff),
    load: vi.fn<AnyFn>(),
    deviceReadsText: false,
    liveCamera: false,
  }),
}))
vi.mock('@/features/auth/composables/usePermissions', () => ({ usePermissions: () => ({ hasPermission: () => state.canRequest }) }))
vi.mock('@/features/book-requests/composables/useBookRequestVisibility', () => ({
  useBookRequestVisibility: () => ({ showBookRequests: ref(true) }),
}))

function mountView() {
  return mount(ShelfScanView, { global: { stubs: { RouterLink: RouterLinkStub, PageTitleRow: true } } })
}

beforeEach(() => {
  state.canRequest = true
  state.photoScansOff = false
})

describe('ShelfScanView', () => {
  it('lists the missing book with a request link carrying what was read', () => {
    const wrapper = mountView()
    const requestLinks = wrapper.findAllComponents(RouterLinkStub).filter((link) => (link.props('to') as { name?: string }).name === 'book-requests')
    expect(requestLinks).toHaveLength(1)
    expect(requestLinks[0]!.props('to')).toEqual({
      name: 'book-requests',
      query: { tab: 'search', requestTitle: 'Solaris', requestAuthor: 'Stanisław Lem' },
    })
    expect(wrapper.text()).toContain('Solaris')
  })

  it('links the owned book to its page and numbers rows as the photo markers do', () => {
    const wrapper = mountView()
    const detail = wrapper.findAllComponents(RouterLinkStub).find((link) => (link.props('to') as { name?: string }).name === 'book-detail')
    expect(detail?.props('to')).toEqual({ name: 'book-detail', params: { bookId: 11 } })
    expect(wrapper.findAll('figure [aria-hidden="true"]')).toHaveLength(1)
  })

  it('hides request links from a reader who cannot request', () => {
    state.canRequest = false
    const wrapper = mountView()
    const requestLinks = wrapper.findAllComponents(RouterLinkStub).filter((link) => (link.props('to') as { name?: string }).name === 'book-requests')
    expect(requestLinks).toHaveLength(0)
  })

  it('explains that photo scans are off instead of offering a photo', () => {
    state.photoScansOff = true
    const wrapper = mountView()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    expect(wrapper.find('input[type="file"]').exists()).toBe(false)
  })
})
