import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { ref } from 'vue'
import type { BookDetail } from '@bookorbit/types'
import type { OfflineDownloadRecord } from '../lib/offline-records'

const mocks = vi.hoisted(() => ({
  startDownload: vi.fn<(bookId: number, fileId: number) => Promise<string>>(),
  retryDownload: vi.fn<(record: unknown) => Promise<string>>(),
  toastSuccess: vi.fn<(message: string) => void>(),
  toastError: vi.fn<(message: string) => void>(),
}))

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn<(to: unknown) => void>() }) }))
vi.mock('vue-sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }))

const records = ref<OfflineDownloadRecord[]>([])
const progress = ref<Record<string, unknown>>({})
const offline = ref(false)

vi.mock('../composables/useOfflineDownloads', () => ({
  useOfflineDownloads: () => ({
    records,
    progress,
    support: () => 'ok',
    startDownload: mocks.startDownload,
    retryDownload: mocks.retryDownload,
    cancelDownload: vi.fn<(id: string) => Promise<void>>(),
    deleteDownload: vi.fn<(id: string) => Promise<void>>(),
  }),
}))
vi.mock('../composables/useOfflineMode', () => ({ useOfflineMode: () => ({ offline }) }))
vi.mock('../composables/useOfflineSync', () => ({ useOfflineSync: () => ({}) }))

import OfflineDownloadButton from '../components/OfflineDownloadButton.vue'

const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: {} } })

const book = {
  id: 5,
  title: 'Dune',
  formatPriority: null,
  files: [{ id: 9, format: 'epub', role: 'primary', sizeBytes: 2048 }],
} as unknown as BookDetail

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
    bytesDone: 512,
    bytesTotal: 2048,
    itemsDone: 1,
    itemsTotal: 4,
    status: 'downloading',
    failure: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: null,
    ...overrides,
  }
}

function mountButton() {
  return mount(OfflineDownloadButton, { props: { book }, global: { plugins: [i18n], stubs: { ConfirmDialog: true } } })
}

describe('OfflineDownloadButton', () => {
  beforeEach(() => {
    records.value = []
    progress.value = {}
    offline.value = false
    vi.clearAllMocks()
  })

  it('downloads a single-format book into the app with one tap', async () => {
    mocks.startDownload.mockResolvedValue('started')
    const wrapper = mountButton()

    await wrapper.get('[data-test="offline-download-direct"]').trigger('click')
    await flushPromises()

    expect(mocks.startDownload).toHaveBeenCalledWith(5, 9)
    expect(mocks.toastSuccess).toHaveBeenCalledWith('bookorbitpp.offline.toast.started')
  })

  it('shows how far a running download has come', () => {
    records.value = [makeRecord()]
    progress.value = { '5:9': { bytesDone: 1024, bytesTotal: 2048, itemsDone: 2, itemsTotal: 4 } }
    const wrapper = mountButton()

    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('50')
    expect(wrapper.get('button').attributes('aria-label')).toBe('bookorbitpp.offline.button.downloading')
  })

  it('says a download waits for the server', () => {
    records.value = [makeRecord({ status: 'waiting' })]
    const wrapper = mountButton()

    expect(wrapper.get('button').attributes('aria-label')).toBe('bookorbitpp.offline.status.waiting')
  })

  it('cannot start a download while the server is away', () => {
    offline.value = true
    const wrapper = mountButton()

    const button = wrapper.get('button')
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.attributes('title')).toBe('bookorbitpp.offline.mode.needsServer')
  })
})
