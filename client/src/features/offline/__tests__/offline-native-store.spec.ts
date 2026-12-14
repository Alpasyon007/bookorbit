import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

vi.mock('@/lib/api', () => ({ api: vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>() }))

import type { NativeOfflinePlugin } from '@/features/native/offline-plugin'
import { api } from '@/lib/api'
import { readCachedJson, writeCachedJson } from '../lib/offline-cache'
import { createMemoryBackend, setOfflineBackendForTests } from '../lib/offline-db'
import { getOfflineAssetObjectUrl, getOfflineFileResponse, openOfflinePages } from '../lib/offline-files'
import { saveDownloadRecord, type OfflineDownloadRecord } from '../lib/offline-records'
import { rememberOfflineUser } from '../lib/offline-user'

type MockPlugin = Pick<{ [K in keyof NativeOfflinePlugin]: Mock<NativeOfflinePlugin[K]> }, 'has' | 'putJson'>

let plugin: MockPlugin
let stored: Set<string>

function record(overrides: Partial<OfflineDownloadRecord> = {}): OfflineDownloadRecord {
  return {
    id: '5:9',
    userId: 7,
    bookId: 5,
    fileId: 9,
    format: 'cbz',
    kind: 'comic',
    title: 'Saga',
    authors: [],
    seriesName: null,
    coverUrl: null,
    pageSource: 'cbz',
    pageCount: 3,
    urls: ['/api/v1/books/5', '/api/v1/reading-progress?fileId=9'],
    bytesDone: 1,
    bytesTotal: 1,
    itemsDone: 1,
    itemsTotal: 1,
    status: 'complete',
    failure: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: '2026-01-01T00:00:00.000Z',
    instanceId: 'inst-1',
    ...overrides,
  }
}

describe('offline storage in the Android app', () => {
  beforeEach(() => {
    stored = new Set()
    plugin = {
      has: vi.fn<NativeOfflinePlugin['has']>().mockImplementation(async ({ url }) => ({ stored: stored.has(url) })),
      putJson: vi.fn<NativeOfflinePlugin['putJson']>().mockResolvedValue(undefined),
    }
    ;(window as unknown as Record<string, unknown>).Capacitor = { isNativePlatform: () => true, Plugins: { BookOrbitOffline: plugin } }
    ;(window as unknown as Record<string, unknown>).__BOOKORBITPP__ = { server: 'https://books.example', instanceId: 'inst-1', appVersion: '1' }
    vi.mocked(api).mockReset()
    setOfflineBackendForTests(createMemoryBackend())
    rememberOfflineUser(7)
  })

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).Capacitor
    delete (window as unknown as Record<string, unknown>).__BOOKORBITPP__
    rememberOfflineUser(null)
  })

  it('reads a stored JSON snapshot through the app, and nothing it does not hold', async () => {
    stored.add('/api/v1/books/5')
    vi.mocked(api).mockResolvedValue(new Response(JSON.stringify({ id: 5 }), { headers: { 'X-BookOrbitPP-Offline': '1' } }))

    expect(await readCachedJson('/api/v1/books/5')).toEqual({ id: 5 })
    expect(await readCachedJson('/api/v1/books/6')).toBeNull()
    expect(api).toHaveBeenCalledExactlyOnceWith('/api/v1/books/5')
  })

  it('stores a fresher snapshot with every download that holds its URL', async () => {
    await saveDownloadRecord(record())
    await saveDownloadRecord(record({ id: '5:10', fileId: 10 }))
    await saveDownloadRecord(record({ id: '6:11', bookId: 6, fileId: 11, urls: ['/api/v1/books/6'] }))

    await writeCachedJson('/api/v1/reading-progress?fileId=9', { items: [{ fileId: 9, percentage: 50 }] })

    expect(plugin.putJson.mock.calls.map(([call]) => call.id).sort()).toEqual(['5:10', '5:9'])
    expect(JSON.parse(plugin.putJson.mock.calls[0]![0].body)).toEqual({ items: [{ fileId: 9, percentage: 50 }] })
  })

  it('opens downloaded comic pages and audio tracks by their own URLs, which the app serves from disk', async () => {
    await saveDownloadRecord(record())
    stored.add('/api/v1/cbz/files/9/pages/0')
    stored.add('/api/v1/audiobooks/5/assets/aud_1/content')

    expect(await openOfflinePages('cbz', 9)).toEqual({
      pageCount: 3,
      urls: ['/api/v1/cbz/files/9/pages/0', '/api/v1/cbz/files/9/pages/1', '/api/v1/cbz/files/9/pages/2'],
    })
    expect(await getOfflineAssetObjectUrl('/api/v1/audiobooks/5/assets/aud_1/content')).toBe('/api/v1/audiobooks/5/assets/aud_1/content')
    expect(await getOfflineAssetObjectUrl('/api/v1/audiobooks/5/assets/aud_2/content')).toBeNull()
  })

  it('hands a reader the stored file of a finished download only', async () => {
    await saveDownloadRecord(record({ id: '5:9', fileId: 9, format: 'pdf', kind: 'pdf', pageSource: null, pageCount: null }))
    stored.add('/api/v1/books/files/9/serve')
    vi.mocked(api).mockResolvedValue(new Response('pdf-bytes'))

    expect(await (await getOfflineFileResponse(9))!.text()).toBe('pdf-bytes')
    expect(await getOfflineFileResponse(10)).toBeNull()
  })
})
