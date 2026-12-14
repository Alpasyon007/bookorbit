import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { ref } from 'vue'
import type { OfflineDownloadRecord } from '../lib/offline-records'

const mocks = vi.hoisted(() => ({
  push: vi.fn<(location: unknown) => void>(),
  replace: vi.fn<(location: unknown) => void>(),
  query: {} as Record<string, string>,
  support: 'ok' as string,
  deleteDownload: vi.fn<(id: string) => Promise<void>>(),
  retryDownload: vi.fn<(record: unknown) => Promise<string>>(),
  cancelDownload: vi.fn<(id: string) => Promise<void>>(),
  cancelAllDownloads: vi.fn<() => Promise<void>>(),
  removeGroup: vi.fn<(group: string) => Promise<void>>(),
  syncNow: vi.fn<() => Promise<void>>(),
  toastSuccess: vi.fn<(message: string) => void>(),
  toastError: vi.fn<(message: string) => void>(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  useRoute: () => ({ query: mocks.query }),
}))
vi.mock('vue-sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }))

const records = ref<OfflineDownloadRecord[]>([])
const pendingCount = ref(0)
const offline = ref(false)

vi.mock('../composables/useOfflineDownloads', () => ({
  groupOf: (kind: string) => (kind === 'audiobook' ? 'listening' : 'reading'),
  useOfflineDownloads: () => ({
    records,
    progress: ref({}),
    loaded: ref(true),
    persisted: ref(true),
    storage: ref({ usedBytes: 3072, freeBytes: 1024, readingBytes: 2048, listeningBytes: 1024 }),
    native: false,
    refreshEstimate: vi.fn<() => Promise<void>>(),
    support: () => mocks.support,
    deleteDownload: mocks.deleteDownload,
    retryDownload: mocks.retryDownload,
    cancelDownload: mocks.cancelDownload,
    cancelAllDownloads: mocks.cancelAllDownloads,
    removeGroup: mocks.removeGroup,
  }),
}))
vi.mock('../composables/useOfflineSync', () => ({
  useOfflineSync: () => ({ pendingCount, syncing: ref(false), syncNow: mocks.syncNow }),
}))
vi.mock('../composables/useOfflineMode', () => ({ useOfflineMode: () => ({ offline }) }))
vi.mock('../composables/useOfflineCover', () => ({ useOfflineCover: () => ref(null) }))

import DownloadsView from '../views/DownloadsView.vue'

const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: {} } })

const PageTitleRowStub = {
  props: ['title'],
  template: '<header><h1>{{ title }}</h1><slot name="facts" /><slot name="actions" /></header>',
}
const ConfirmDialogStub = {
  props: ['open', 'title'],
  emits: ['confirm', 'cancel'],
  template:
    '<div v-if="open" data-testid="confirm"><span>{{ title }}</span><button data-testid="confirm-yes" @click="$emit(\'confirm\')">yes</button></div>',
}

function makeRecord(overrides: Partial<OfflineDownloadRecord> = {}): OfflineDownloadRecord {
  return {
    id: '5:9',
    userId: 7,
    bookId: 5,
    fileId: 9,
    format: 'epub',
    kind: 'ebook',
    title: 'Dune',
    authors: ['Frank Herbert'],
    seriesName: null,
    coverUrl: null,
    pageSource: null,
    pageCount: null,
    urls: [],
    bytesDone: 2048,
    bytesTotal: 2048,
    itemsDone: 1,
    itemsTotal: 1,
    status: 'complete',
    failure: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: null,
    ...overrides,
  }
}

function mountView() {
  return mount(DownloadsView, {
    global: { plugins: [i18n], stubs: { PageTitleRow: PageTitleRowStub, ConfirmDialog: ConfirmDialogStub } },
  })
}

function titlesIn(wrapper: ReturnType<typeof mountView>, section: string): string[] {
  return wrapper.findAll(`[data-section="${section}"] li p.font-semibold`).map((node) => node.text())
}

describe('DownloadsView', () => {
  beforeEach(() => {
    records.value = []
    pendingCount.value = 0
    offline.value = false
    Object.keys(mocks.query).forEach((key) => delete mocks.query[key])
    mocks.support = 'ok'
    vi.clearAllMocks()
  })

  it('explains how to download when nothing is downloaded', () => {
    const wrapper = mountView()

    expect(wrapper.text()).toContain('bookorbitpp.offline.emptyTitle')
    expect(wrapper.find('[data-test="download-storage"]').exists()).toBe(false)
  })

  it('opens a downloaded book in its reader', async () => {
    records.value = [makeRecord()]
    const wrapper = mountView()

    await wrapper.get('li button').trigger('click')

    expect(mocks.push).toHaveBeenCalledWith({ name: 'reader', params: { bookId: 5, fileId: 9 }, query: { format: 'epub' } })
  })

  it('splits reading and listening, sorted by reading progress, with incoming downloads apart', () => {
    records.value = [
      makeRecord({ id: '1:1', title: 'Unopened', progress: null }),
      makeRecord({ id: '2:2', title: 'Halfway', progress: 50 }),
      makeRecord({ id: '3:3', title: 'Started', progress: 10 }),
      makeRecord({ id: '4:4', title: 'Heard', kind: 'audiobook', format: 'm4b' }),
      makeRecord({ id: '6:6', title: 'Arriving', status: 'downloading' }),
    ]
    const wrapper = mountView()

    expect(titlesIn(wrapper, 'reading')).toEqual(['Halfway', 'Started', 'Unopened'])
    expect(titlesIn(wrapper, 'listening')).toEqual(['Heard'])
    expect(titlesIn(wrapper, 'incoming')).toEqual(['Arriving'])
    expect(wrapper.find('[data-test="download-storage"]').exists()).toBe(true)
  })

  it('searches downloaded titles, authors and series offline', async () => {
    records.value = [makeRecord({ id: '1:1', title: 'Dune' }), makeRecord({ id: '2:2', title: 'Emma', authors: ['Jane Austen'] })]
    const wrapper = mountView()

    await wrapper.get('[data-test="download-search"]').setValue('austen')
    expect(titlesIn(wrapper, 'reading')).toEqual(['Emma'])

    await wrapper.get('[data-test="download-search"]').setValue('nothing like it')
    expect(wrapper.text()).toContain('bookorbitpp.offline.search.noMatch')
  })

  it('cancels every incoming download after confirmation', async () => {
    records.value = [makeRecord({ id: '1:1', status: 'downloading' }), makeRecord({ id: '2:2', status: 'waiting' })]
    mocks.cancelAllDownloads.mockResolvedValue(undefined)
    const wrapper = mountView()

    await wrapper.get('[data-section="incoming"] [data-test="section-bulk"]').trigger('click')
    expect(wrapper.text()).toContain('bookorbitpp.offline.confirmCancelAll.title')
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()

    expect(mocks.cancelAllDownloads).toHaveBeenCalledOnce()
    expect(mocks.toastSuccess).toHaveBeenCalled()
  })

  it('removes listening files without touching reading files', async () => {
    records.value = [makeRecord({ id: '1:1' }), makeRecord({ id: '4:4', kind: 'audiobook', format: 'm4b' })]
    mocks.removeGroup.mockResolvedValue(undefined)
    const wrapper = mountView()

    await wrapper.get('[data-section="listening"] [data-test="section-bulk"]').trigger('click')
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()

    expect(mocks.removeGroup).toHaveBeenCalledExactlyOnceWith('listening')
  })

  it('removes a download after confirmation', async () => {
    records.value = [makeRecord()]
    mocks.deleteDownload.mockResolvedValue(undefined)
    const wrapper = mountView()

    const buttons = wrapper.findAll('li button')
    await buttons[buttons.length - 1]!.trigger('click')
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()

    expect(mocks.deleteDownload).toHaveBeenCalledWith('5:9')
    expect(mocks.toastSuccess).toHaveBeenCalled()
  })

  it('offers to sync changes made offline', async () => {
    pendingCount.value = 2
    mocks.syncNow.mockResolvedValue(undefined)
    const wrapper = mountView()

    expect(wrapper.text()).toContain('bookorbitpp.offline.sync.pending')
    await wrapper.get('header button').trigger('click')

    expect(mocks.syncNow).toHaveBeenCalled()
  })

  it('says it works offline while the server is away', () => {
    offline.value = true
    const wrapper = mountView()

    expect(wrapper.text()).toContain('bookorbitpp.offline.offlineNotice')
  })

  it('says why downloads cannot work on a plain http server', () => {
    mocks.support = 'insecure'
    const wrapper = mountView()

    expect(wrapper.text()).toContain('bookorbitpp.offline.toast.insecure')
  })

  it('drops the Android shell launch marker from the address', async () => {
    mocks.query['bookorbit-offline'] = '1'
    mountView()
    await flushPromises()

    expect(mocks.replace).toHaveBeenCalledWith({ query: {} })
  })
})
