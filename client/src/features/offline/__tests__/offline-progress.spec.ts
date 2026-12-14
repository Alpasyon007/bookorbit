import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ api: vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>() }))

import { createMemoryCache, readCachedJson, setOfflineCacheForTests, writeCachedJson } from '../lib/offline-cache'
import { createMemoryBackend, setOfflineBackendForTests } from '../lib/offline-db'
import { offlineFileProgress, queueAudioPosition, queueProgressWrite, withPendingProgress } from '../lib/offline-progress'
import { listQueuedOps } from '../lib/offline-queue'
import { rememberOfflineUser } from '../lib/offline-user'

const USER = 7

describe('offline progress', () => {
  beforeEach(() => {
    setOfflineCacheForTests(createMemoryCache())
    setOfflineBackendForTests(createMemoryBackend())
    rememberOfflineUser(USER)
  })

  afterEach(() => {
    setOfflineCacheForTests(undefined)
    rememberOfflineUser(null)
  })

  it('cannot queue anything before a user signed in on this device', async () => {
    rememberOfflineUser(null)
    localStorage.clear()

    expect(await queueProgressWrite({ fileId: 1, percentage: 5 })).toBe(false)
  })

  it('stamps a queued position with when the reader moved', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-03-01T10:00:00.000Z'))
    await queueProgressWrite({ fileId: 1, kind: 'text', percentage: 5 })
    vi.useRealTimers()

    const [entry] = await listQueuedOps(USER)
    expect(entry?.op).toMatchObject({ type: 'progress', write: { fileId: 1, percentage: 5 } })
    expect(entry?.op.type === 'progress' && Date.parse(entry.op.write.editedAt!)).toBeGreaterThan(0)
  })

  it('opens at a queued position newer than the one the server sent', async () => {
    await queueProgressWrite({
      fileId: 1,
      kind: 'text',
      percentage: 60,
      text: { cfi: 'epubcfi(/6/8)', page: null },
      editedAt: '2026-03-02T00:00:00.000Z',
    })
    const server = {
      fileId: 1,
      percentage: 20,
      cfi: 'epubcfi(/6/2)',
      textUpdatedAt: '2026-03-01T00:00:00.000Z',
      updatedAt: '2026-03-01T00:00:00.000Z',
    }

    const merged = await withPendingProgress(1, server as never)

    expect(merged).toMatchObject({ percentage: 60, cfi: 'epubcfi(/6/8)', textUpdatedAt: '2026-03-02T00:00:00.000Z' })
  })

  it('keeps a newer position another device saved over an older queued one', async () => {
    await queueProgressWrite({ fileId: 1, kind: 'text', percentage: 60, text: { cfi: 'a' }, editedAt: '2026-03-01T00:00:00.000Z' })
    const server = { fileId: 1, percentage: 80, cfi: 'b', textUpdatedAt: '2026-03-05T00:00:00.000Z', updatedAt: '2026-03-05T00:00:00.000Z' }

    expect(await withPendingProgress(1, server as never)).toMatchObject({ percentage: 80, cfi: 'b' })
  })

  it('reads the position saved with the download when offline', async () => {
    await writeCachedJson('/api/v1/reading-progress?fileId=1', {
      items: [
        {
          fileId: 1,
          percentage: 33,
          updatedAt: '2026-01-01T00:00:00.000Z',
          text: { cfi: 'epubcfi(/6/4)', page: 12, updatedAt: '2026-01-01T00:00:00.000Z' },
        },
      ],
    })

    expect(await offlineFileProgress(1)).toMatchObject({ percentage: 33, cfi: 'epubcfi(/6/4)', pageNumber: 12 })
    expect(await offlineFileProgress(2)).toBeNull()
  })

  it('makes a queued audiobook position the resume point read offline', async () => {
    await writeCachedJson('/api/v1/audiobooks/5/playback-state', {
      assetId: 'aud_a',
      positionMs: 0,
      revision: 2,
      capturedAt: '2026-01-01T00:00:00.000Z',
    })

    await queueAudioPosition({
      bookId: 5,
      assetId: 'aud_b',
      positionMs: 9000,
      capturedAt: '2026-01-02T00:00:00.000Z',
      operationId: 'op',
      manifestRevision: 'rev',
      percentage: 40,
    })

    expect(await readCachedJson('/api/v1/audiobooks/5/playback-state')).toMatchObject({
      assetId: 'aud_b',
      positionMs: 9000,
      percentage: 40,
      revision: 2,
    })
    expect((await listQueuedOps(USER))[0]?.op).toMatchObject({ type: 'audio-position', bookId: 5, positionMs: 9000 })
  })
})
