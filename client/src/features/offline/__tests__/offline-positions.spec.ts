import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ api: vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>() }))

import { createMemoryCache, readCachedJson, setOfflineCacheForTests } from '../lib/offline-cache'
import { createMemoryBackend, setOfflineBackendForTests } from '../lib/offline-db'
import { pullDownloadedPositions, resetPositionPullForTests } from '../lib/offline-positions'
import { enqueueOfflineOp } from '../lib/offline-queue'
import { getDownloadRecord, saveDownloadPosition, saveDownloadRecord, type OfflineDownloadRecord } from '../lib/offline-records'
import { rememberOfflineUser } from '../lib/offline-user'

const USER = 7

function record(overrides: Partial<OfflineDownloadRecord> = {}): OfflineDownloadRecord {
  return {
    id: '5:9',
    userId: USER,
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
    urls: ['/api/v1/reading-progress?fileId=9'],
    bytesDone: 1,
    bytesTotal: 1,
    itemsDone: 1,
    itemsTotal: 1,
    status: 'complete',
    failure: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: '2026-01-01T00:00:00.000Z',
    progress: 10,
    lastReadAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function json(body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', ...headers } })
}

type Sender = (path: string, init?: RequestInit) => Promise<Response>

describe('pullDownloadedPositions', () => {
  beforeEach(() => {
    setOfflineBackendForTests(createMemoryBackend())
    setOfflineCacheForTests(createMemoryCache())
    resetPositionPullForTests()
    rememberOfflineUser(USER)
  })

  it('brings a downloaded book to where another device read it, for later offline use', async () => {
    await saveDownloadRecord(record())
    const entry = { fileId: 9, percentage: 60, updatedAt: '2026-03-01T00:00:00.000Z' }
    const send = vi.fn<Sender>().mockResolvedValue(json({ items: [entry] }))

    expect(await pullDownloadedPositions({ send })).toBe(1)

    expect(send).toHaveBeenCalledWith('/api/v1/reading-progress?fileId=9')
    expect(await readCachedJson('/api/v1/reading-progress?fileId=9')).toEqual({ items: [entry] })
    expect(await getDownloadRecord('5:9')).toMatchObject({ progress: 60, lastReadAt: '2026-03-01T00:00:00.000Z' })
  })

  it('leaves a book alone while a position read here still waits to be sent', async () => {
    await saveDownloadRecord(record())
    await enqueueOfflineOp(USER, { type: 'progress', fileId: 9, write: { fileId: 9, percentage: 80, editedAt: '2026-04-01T00:00:00.000Z' } })
    const send = vi.fn<Sender>()

    expect(await pullDownloadedPositions({ send, force: true })).toBe(0)
    expect(send).not.toHaveBeenCalled()
  })

  it('stops at an answer the app gave from its own storage', async () => {
    await saveDownloadRecord(record())
    await saveDownloadRecord(record({ id: '6:10', bookId: 6, fileId: 10, urls: [] }))
    const send = vi.fn<Sender>().mockResolvedValue(json({ items: [{ fileId: 9, percentage: 1, updatedAt: null }] }, { 'X-BookOrbitPP-Offline': '1' }))

    expect(await pullDownloadedPositions({ send, force: true })).toBe(0)
    expect(await getDownloadRecord('5:9')).toMatchObject({ progress: 10 })
  })

  it('pulls audiobook places from the playback state', async () => {
    await saveDownloadRecord(record({ id: '8:80', bookId: 8, fileId: 80, kind: 'audiobook', urls: ['/api/v1/audiobooks/8/playback-state'] }))
    const send = vi
      .fn<Sender>()
      .mockResolvedValue(json({ assetId: 'a', positionMs: 5, percentage: 33, capturedAt: '2026-05-01T00:00:00.000Z', revision: 2 }))

    await pullDownloadedPositions({ send, force: true })

    expect(send).toHaveBeenCalledWith('/api/v1/audiobooks/8/playback-state')
    expect(await getDownloadRecord('8:80')).toMatchObject({ progress: 33, lastReadAt: '2026-05-01T00:00:00.000Z' })
  })

  it('runs at most every few minutes unless forced', async () => {
    await saveDownloadRecord(record())
    const send = vi.fn<Sender>().mockResolvedValue(json({ items: [] }))

    await pullDownloadedPositions({ send })
    await pullDownloadedPositions({ send })
    expect(send).toHaveBeenCalledTimes(1)
    await pullDownloadedPositions({ send, force: true })
    expect(send).toHaveBeenCalledTimes(2)
  })
})

describe('saveDownloadPosition', () => {
  beforeEach(() => {
    setOfflineBackendForTests(createMemoryBackend())
    rememberOfflineUser(USER)
  })

  it('never lets an older position replace a newer one', async () => {
    await saveDownloadRecord(record({ progress: 70, lastReadAt: '2026-06-01T00:00:00.000Z' }))

    await saveDownloadPosition({ fileId: 9 }, { progress: 20, at: '2026-05-01T00:00:00.000Z' })
    expect(await getDownloadRecord('5:9')).toMatchObject({ progress: 70 })

    await saveDownloadPosition({ fileId: 9 }, { progress: 75, at: '2026-06-02T00:00:00.000Z' })
    expect(await getDownloadRecord('5:9')).toMatchObject({ progress: 75, lastReadAt: '2026-06-02T00:00:00.000Z' })
  })
})
