import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ api: vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>() }))

import { api } from '@/lib/api'
import { clearBrowserDownloads } from '../lib/browser-downloads'
import { readCachedJson, writeCachedJson } from '../lib/offline-cache'
import { createMemoryBackend, setOfflineBackendForTests } from '../lib/offline-db'
import { enqueueOfflineOp, listQueuedOps } from '../lib/offline-queue'
import { listDownloadRecords, saveDownloadRecord, type OfflineDownloadRecord } from '../lib/offline-records'
import { rememberOfflineUser } from '../lib/offline-user'
import { resetOfflineDownloadsForTests, useOfflineDownloads } from '../composables/useOfflineDownloads'

const USER = 7

const leftover = { id: '5:9', userId: USER, bookId: 5, fileId: 9, kind: 'pdf', status: 'complete', urls: [] } as unknown as OfflineDownloadRecord

describe('downloads in a browser', () => {
  const removeCache = vi.fn<(name: string) => Promise<boolean>>()

  beforeEach(() => {
    removeCache.mockReset().mockResolvedValue(true)
    vi.stubGlobal('caches', { delete: removeCache })
    setOfflineBackendForTests(createMemoryBackend())
    rememberOfflineUser(USER)
    resetOfflineDownloadsForTests()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    delete (window as unknown as Record<string, unknown>).Capacitor
    rememberOfflineUser(null)
  })

  it('downloads nothing and keeps nothing, since only the app does', async () => {
    const downloads = useOfflineDownloads()

    expect(await downloads.startDownload(5, 9)).toBe('unsupported')
    await writeCachedJson('/api/v1/books/5', { id: 5 })

    expect(await readCachedJson('/api/v1/books/5')).toBeNull()
    expect(downloads.records.value).toEqual([])
    expect(api).not.toHaveBeenCalled()
  })

  it('frees what an earlier version stored, but not the changes still waiting to be sent', async () => {
    await saveDownloadRecord(leftover)
    await enqueueOfflineOp(USER, { type: 'session', fileId: 9, sessionId: 's1', body: '{}' })

    await clearBrowserDownloads()

    expect(removeCache.mock.calls.map(([name]) => name)).toEqual(['bookorbit-offline-v1', 'foliate-assets', 'reader-wasm'])
    expect(await listDownloadRecords()).toEqual([])
    expect(await listQueuedOps(USER)).toHaveLength(1)
  })

  it('leaves the app its downloads', async () => {
    ;(window as unknown as Record<string, unknown>).Capacitor = { isNativePlatform: () => true, Plugins: { BookOrbitOffline: {} } }
    await saveDownloadRecord(leftover)

    await clearBrowserDownloads()

    expect(removeCache).not.toHaveBeenCalled()
    expect(await listDownloadRecords()).toHaveLength(1)
  })
})
