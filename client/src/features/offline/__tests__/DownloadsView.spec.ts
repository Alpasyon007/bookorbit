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

vi.mock('../composables/useOfflineDownloads', () => ({
  useOfflineDownloads: () => ({
    records,
    progress: ref({}),
    loaded: ref(true),
    estimate: ref({ usage: 1024, quota: 4096 }),
    persisted: ref(true),
    storageUsed: ref(2048),
    refreshEstimate: vi.fn<() => Promise<void>>(),
    support: () => mocks.support,
    deleteDownload: mocks.deleteDownload,
    retryDownload: mocks.retryDownload,
    cancelDownload: mocks.cancelDownload,
  }),
}))
vi.mock('../composables/useOfflineSync', () => ({
  useOfflineSync: () => ({ pendingCount, syncing: ref(false), syncNow: mocks.syncNow }),
}))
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
  template: '<div v-if="open" data-testid="confirm"><button data-testid="confirm-yes" @click="$emit(\'confirm\')">yes</button></div>',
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
    authors: [],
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

describe('DownloadsView', () => {
  beforeEach(() => {
    records.value = []
    pendingCount.value = 0
    Object.keys(mocks.query).forEach((key) => delete mocks.query[key])
    mocks.support = 'ok'
    vi.clearAllMocks()
  })

  it('explains how to download when nothing is downloaded', () => {
    const wrapper = mountView()

    expect(wrapper.text()).toContain('bookorbitpp.offline.emptyTitle')
  })

  it('opens a downloaded book in its reader', async () => {
    records.value = [makeRecord()]
    const wrapper = mountView()

    await wrapper.get('li button').trigger('click')

    expect(mocks.push).toHaveBeenCalledWith({ name: 'reader', params: { bookId: 5, fileId: 9 }, query: { format: 'epub' } })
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
