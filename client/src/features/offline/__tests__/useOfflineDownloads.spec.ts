import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ api: vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>() }))

import { createMemoryCache, setOfflineCacheForTests } from '../lib/offline-cache'
import { createMemoryBackend, setOfflineBackendForTests } from '../lib/offline-db'
import { saveDownloadRecord, type OfflineDownloadRecord } from '../lib/offline-records'
import { rememberOfflineUser } from '../lib/offline-user'
import { resetOfflineDownloadsForTests, useOfflineDownloads } from '../composables/useOfflineDownloads'

const USER = 7

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
}

const detail = {
  id: 5,
  title: 'Dune',
  authors: [{ id: 1, name: 'Frank Herbert', sortName: null }],
  seriesName: null,
  coverSource: 'extracted',
  coverVersion: 'v1',
  files: [
    { id: 9, format: 'pdf', sizeBytes: 3 },
    { id: 10, format: 'pdf', sizeBytes: 3 },
  ],
}

function server(fileBody: () => Promise<Response> = async () => new Response(new Uint8Array([1, 2, 3]))) {
  return vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(async (url: string, init?: RequestInit) => {
    if (url === '/api/v1/books/5') return json(detail)
    if (url.startsWith('/api/v1/books/5/cover')) return new Response(new Uint8Array([7]))
    if (url.startsWith('/api/v1/reading-progress')) return json({ items: [] })
    if (url.startsWith('/api/v1/books/5/annotations')) return json({ items: [], total: 0 })
    if (url.startsWith('/api/v1/books/files/')) {
      if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError')
      return fileBody()
    }
    throw new Error(`unexpected ${url}`)
  })
}

let cache: ReturnType<typeof createMemoryCache>

async function settle(predicate: () => boolean) {
  await vi.waitFor(() => expect(predicate()).toBe(true))
}

describe('useOfflineDownloads', () => {
  beforeEach(() => {
    vi.stubGlobal('caches', {})
    vi.stubGlobal('indexedDB', {})
    cache = createMemoryCache()
    setOfflineCacheForTests(cache)
    setOfflineBackendForTests(createMemoryBackend())
    rememberOfflineUser(USER)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    setOfflineCacheForTests(undefined)
    rememberOfflineUser(null)
  })

  it('downloads a book with its metadata and reports it complete', async () => {
    resetOfflineDownloadsForTests(server())
    const downloads = useOfflineDownloads()

    expect(await downloads.startDownload(5, 9)).toBe('started')
    await settle(() => downloads.records.value[0]?.status === 'complete')

    const record = downloads.records.value[0]!
    expect(record).toMatchObject({ id: '5:9', userId: USER, kind: 'pdf', title: 'Dune', bytesDone: 4, failure: null })
    expect(cache.keys()).toEqual(
      expect.arrayContaining(['/api/v1/books/5', '/api/v1/books/files/9/serve', '/api/v1/books/5/cover?size=display&t=v1']),
    )
    expect(downloads.storageUsed.value).toBe(4)
    expect(downloads.recordFor(5, 9)?.id).toBe('5:9')
    expect(await downloads.startDownload(5, 9)).toBe('exists')
  })

  it('needs a signed-in user', async () => {
    rememberOfflineUser(null)
    resetOfflineDownloadsForTests(server())

    expect(await useOfflineDownloads().startDownload(5, 9)).toBe('signedOut')
  })

  it('throws away what a cancelled download stored', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    resetOfflineDownloadsForTests(
      server(async () => {
        await gate
        throw new DOMException('aborted', 'AbortError')
      }),
    )
    const downloads = useOfflineDownloads()

    await downloads.startDownload(5, 9)
    await settle(() => downloads.records.value[0]?.status === 'downloading')
    const cancelling = downloads.cancelDownload('5:9')
    release()
    await cancelling
    await settle(() => downloads.records.value.length === 0)

    expect(cache.keys()).toEqual([])
  })

  it('keeps entries another download of the same book still needs', async () => {
    resetOfflineDownloadsForTests(server())
    const downloads = useOfflineDownloads()
    await downloads.startDownload(5, 9)
    await settle(() => downloads.records.value.some((record) => record.id === '5:9' && record.status === 'complete'))
    await downloads.startDownload(5, 10)
    await settle(() => downloads.records.value.some((record) => record.id === '5:10' && record.status === 'complete'))

    await downloads.deleteDownload('5:9')

    expect(cache.keys()).not.toContain('/api/v1/books/files/9/serve')
    expect(cache.keys()).toEqual(expect.arrayContaining(['/api/v1/books/5', '/api/v1/books/files/10/serve']))
  })

  it('marks a download left running by an earlier page as interrupted', async () => {
    await saveDownloadRecord({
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
      urls: [],
      bytesDone: 1,
      bytesTotal: 3,
      itemsDone: 1,
      itemsTotal: 3,
      status: 'downloading',
      failure: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      completedAt: null,
    } satisfies OfflineDownloadRecord)
    resetOfflineDownloadsForTests(server())
    const downloads = useOfflineDownloads()

    await settle(() => downloads.loaded.value)

    expect(downloads.records.value[0]).toMatchObject({ status: 'failed', failure: 'interrupted' })
  })
})
