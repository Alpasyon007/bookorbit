import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

vi.mock('@/lib/api', () => ({ api: vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>() }))

import type { NativeJobStatus, NativeOfflinePlugin } from '@/features/native/offline-plugin'
import { api } from '@/lib/api'
import { createMemoryBackend, setOfflineBackendForTests } from '../lib/offline-db'
import { getDownloadRecord, saveDownloadRecord, type OfflineDownloadRecord } from '../lib/offline-records'
import { rememberOfflineUser } from '../lib/offline-user'
import { resetOfflineDownloadsForTests, useOfflineDownloads } from '../composables/useOfflineDownloads'

const USER = 7
const INSTANCE = 'inst-1'

type MockPlugin = { [K in keyof NativeOfflinePlugin]: Mock<NativeOfflinePlugin[K]> }

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
}

const detail = {
  id: 5,
  title: 'Dune',
  authors: [{ id: 1, name: 'Frank Herbert', sortName: null }],
  seriesName: 'Dune',
  coverSource: 'extracted',
  coverVersion: 'v1',
  files: [{ id: 9, format: 'pdf', sizeBytes: 300 }],
}

function server() {
  return vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(async (input) => {
    const url = String(input)
    if (url === '/api/v1/books/5') return json(detail)
    if (url.startsWith('/api/v1/books/5/annotations')) return json({ items: [{ id: 1 }], total: 1 })
    if (url.startsWith('/api/v1/reading-progress')) return json({ items: [{ fileId: 9, percentage: 42, updatedAt: '2026-02-01T00:00:00.000Z' }] })
    throw new Error(`unexpected ${url}`)
  })
}

function status(overrides: Partial<NativeJobStatus> = {}): NativeJobStatus {
  return {
    id: '5:9',
    bookId: 5,
    kind: 'pdf',
    state: 'queued',
    failure: null,
    bytesDone: 0,
    bytesTotal: 300,
    itemsDone: 0,
    itemsTotal: 4,
    storedBytes: 0,
    instanceId: INSTANCE,
    ...overrides,
  }
}

let plugin: MockPlugin
let emitProgress: (status: NativeJobStatus) => void

function installApp(): MockPlugin {
  const created: MockPlugin = {
    enqueue: vi.fn<NativeOfflinePlugin['enqueue']>().mockImplementation(async ({ job }) => status({ id: job.id })),
    cancel: vi.fn<NativeOfflinePlugin['cancel']>().mockResolvedValue(undefined),
    cancelAll: vi.fn<NativeOfflinePlugin['cancelAll']>().mockResolvedValue(undefined),
    resume: vi.fn<NativeOfflinePlugin['resume']>().mockImplementation(async ({ id }) => status({ id, state: 'running', bytesDone: 30 })),
    remove: vi.fn<NativeOfflinePlugin['remove']>().mockResolvedValue(undefined),
    list: vi.fn<NativeOfflinePlugin['list']>().mockResolvedValue({ jobs: [] }),
    storage: vi
      .fn<NativeOfflinePlugin['storage']>()
      .mockResolvedValue({ usedBytes: 900, freeBytes: 10_000, byKind: { ebook: 100, pdf: 200, comic: 0, audiobook: 600 } }),
    has: vi.fn<NativeOfflinePlugin['has']>().mockResolvedValue({ stored: true }),
    putJson: vi.fn<NativeOfflinePlugin['putJson']>().mockResolvedValue(undefined),
    addListener: vi.fn<NativeOfflinePlugin['addListener']>().mockImplementation(async (_event, listener) => {
      emitProgress = listener
      return { remove: async () => {} }
    }),
  }
  ;(window as unknown as Record<string, unknown>).Capacitor = { isNativePlatform: () => true, Plugins: { BookOrbitOffline: created } }
  ;(window as unknown as Record<string, unknown>).__BOOKORBITPP__ = { server: 'https://books.example', instanceId: INSTANCE, appVersion: '1' }
  return created
}

function record(overrides: Partial<OfflineDownloadRecord> = {}): OfflineDownloadRecord {
  return {
    id: '5:9',
    userId: USER,
    bookId: 5,
    fileId: 9,
    format: 'pdf',
    kind: 'pdf',
    title: 'Dune',
    authors: [],
    seriesName: null,
    coverUrl: null,
    pageSource: null,
    pageCount: null,
    urls: ['/api/v1/books/5', '/api/v1/books/files/9/serve'],
    bytesDone: 0,
    bytesTotal: 300,
    itemsDone: 0,
    itemsTotal: 4,
    status: 'downloading',
    failure: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: null,
    instanceId: INSTANCE,
    ...overrides,
  }
}

async function settle(predicate: () => boolean) {
  await vi.waitFor(() => expect(predicate()).toBe(true))
}

describe('useOfflineDownloads in the Android app', () => {
  beforeEach(() => {
    plugin = installApp()
    // The app's proxy answers stored URLs; here the same fake server stands in for it.
    vi.mocked(api).mockImplementation(server())
    vi.stubGlobal('isSecureContext', false)
    setOfflineBackendForTests(createMemoryBackend())
    rememberOfflineUser(USER)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    delete (window as unknown as Record<string, unknown>).Capacitor
    delete (window as unknown as Record<string, unknown>).__BOOKORBITPP__
    rememberOfflineUser(null)
  })

  it('hands the planned download to the app and follows its reports to completion', async () => {
    const send = server()
    resetOfflineDownloadsForTests(send)
    const downloads = useOfflineDownloads()

    expect(await downloads.startDownload(5, 9)).toBe('started')
    const [{ job }] = plugin.enqueue.mock.calls[0]!
    expect(job).toMatchObject({ id: '5:9', bookId: 5, kind: 'pdf', title: 'Dune' })
    expect(job.items.map((item) => item.url)).toEqual(
      expect.arrayContaining(['/api/v1/books/5', '/api/v1/books/files/9/serve', '/api/v1/reading-progress?fileId=9']),
    )
    expect(downloads.records.value[0]).toMatchObject({ status: 'queued', instanceId: INSTANCE })

    emitProgress(status({ state: 'running', bytesDone: 150 }))
    await settle(() => downloads.records.value[0]?.status === 'downloading')
    expect(downloads.progress.value['5:9']).toMatchObject({ bytesDone: 150, bytesTotal: 300 })

    emitProgress(status({ state: 'waiting', bytesDone: 150 }))
    await settle(() => downloads.records.value[0]?.status === 'waiting')
    expect(downloads.progress.value['5:9']).toBeUndefined()

    emitProgress(status({ state: 'complete', bytesDone: 300, itemsDone: 4, storedBytes: 320 }))
    await settle(() => downloads.records.value[0]?.status === 'complete' && downloads.records.value[0]?.progress === 42)
    expect(downloads.records.value[0]).toMatchObject({ bytesDone: 320, failure: null, lastReadAt: '2026-02-01T00:00:00.000Z' })
    expect(send).toHaveBeenCalledWith(expect.stringContaining('/api/v1/books/5/annotations'))
    expect(await getDownloadRecord('5:9')).toMatchObject({ status: 'complete' })
  })

  it('needs a signed-in user', async () => {
    rememberOfflineUser(null)
    resetOfflineDownloadsForTests(server())

    expect(await useOfflineDownloads().startDownload(5, 9)).toBe('signedOut')
    expect(plugin.enqueue).not.toHaveBeenCalled()
  })

  it('shows why the app gave up and resumes it on retry', async () => {
    resetOfflineDownloadsForTests(server())
    const downloads = useOfflineDownloads()
    await downloads.startDownload(5, 9)

    emitProgress(status({ state: 'failed', failure: 'storage' }))
    await settle(() => downloads.records.value[0]?.status === 'failed')
    expect(downloads.records.value[0]!.failure).toBe('quota')

    expect(await downloads.retryDownload(downloads.records.value[0]!)).toBe('started')
    expect(plugin.resume).toHaveBeenCalledWith({ id: '5:9' })
    expect(downloads.records.value[0]).toMatchObject({ status: 'downloading', failure: null })
  })

  it('cancels one download, or every incoming one, through the app and forgets them', async () => {
    await saveDownloadRecord(record({ id: '5:9' }))
    await saveDownloadRecord(record({ id: '6:10', bookId: 6, fileId: 10, status: 'waiting' }))
    await saveDownloadRecord(record({ id: '7:11', bookId: 7, fileId: 11, status: 'complete' }))
    plugin.list.mockResolvedValue({
      jobs: [status({ id: '5:9', state: 'running' }), status({ id: '6:10', bookId: 6, state: 'waiting' }), status({ id: '7:11', state: 'complete' })],
    })
    resetOfflineDownloadsForTests(server())
    const downloads = useOfflineDownloads()
    await settle(() => downloads.loaded.value && downloads.records.value.length === 3)

    await downloads.cancelDownload('5:9')
    expect(plugin.cancel).toHaveBeenCalledWith({ id: '5:9' })
    expect(plugin.remove).toHaveBeenCalledWith({ id: '5:9' })

    await downloads.cancelAllDownloads()
    expect(plugin.cancelAll).toHaveBeenCalledOnce()
    expect(plugin.remove).toHaveBeenCalledWith({ id: '6:10' })
    expect(downloads.records.value.map((entry) => entry.id)).toEqual(['7:11'])
    expect(await getDownloadRecord('6:10')).toBeUndefined()
  })

  it('removes reading and listening files apart', async () => {
    await saveDownloadRecord(record({ id: '5:9', status: 'complete' }))
    await saveDownloadRecord(record({ id: '8:80', bookId: 8, fileId: 80, kind: 'audiobook', format: 'm4b', status: 'complete' }))
    plugin.list.mockResolvedValue({
      jobs: [status({ id: '5:9', state: 'complete' }), status({ id: '8:80', bookId: 8, kind: 'audiobook', state: 'complete' })],
    })
    resetOfflineDownloadsForTests(server())
    const downloads = useOfflineDownloads()
    await settle(() => downloads.records.value.length === 2)

    await downloads.removeGroup('listening')

    expect(plugin.remove).toHaveBeenCalledExactlyOnceWith({ id: '8:80' })
    expect(downloads.records.value.map((entry) => entry.id)).toEqual(['5:9'])
  })

  it('catches up with transfers the app ran while the page was closed', async () => {
    await saveDownloadRecord(record({ id: '5:9', status: 'downloading' }))
    await saveDownloadRecord(record({ id: '6:10', bookId: 6, fileId: 10, status: 'complete' }))
    plugin.list.mockResolvedValue({ jobs: [status({ id: '5:9', state: 'complete', bytesDone: 300, storedBytes: 300 })] })
    resetOfflineDownloadsForTests(server())
    const downloads = useOfflineDownloads()

    await settle(() => downloads.records.value.find((entry) => entry.id === '5:9')?.status === 'complete')
    expect(downloads.records.value.find((entry) => entry.id === '6:10')).toMatchObject({ status: 'failed', failure: 'interrupted' })
  })

  it('reports storage from the app, split into reading and listening', async () => {
    resetOfflineDownloadsForTests(server())
    const downloads = useOfflineDownloads()
    await settle(() => downloads.storage.value.usedBytes === 900)

    expect(downloads.storage.value).toEqual({ usedBytes: 900, freeBytes: 10_000, readingBytes: 300, listeningBytes: 600 })
  })

  it('hides downloads that belong to another server', async () => {
    await saveDownloadRecord(record({ id: '5:9', status: 'complete', instanceId: 'other' }))
    resetOfflineDownloadsForTests(server())
    const downloads = useOfflineDownloads()
    await settle(() => downloads.loaded.value)

    expect(downloads.records.value).toEqual([])
  })
})
