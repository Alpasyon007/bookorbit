import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ api: vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>() }))

import { createMemoryCache, readCachedJson, setOfflineCacheForTests } from '../lib/offline-cache'
import { createMemoryBackend, setOfflineBackendForTests } from '../lib/offline-db'
import { enqueueOfflineOp, listQueuedOps, resolveMarkId } from '../lib/offline-queue'
import { getDownloadRecord, saveDownloadRecord, type OfflineDownloadRecord } from '../lib/offline-records'
import { flushOfflineQueue, onOfflineSynced, type SyncSummary } from '../lib/offline-sync'
import { rememberOfflineUser } from '../lib/offline-user'

const USER = 7

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function audiobookRecord(): OfflineDownloadRecord {
  return {
    id: '5:50',
    userId: USER,
    bookId: 5,
    fileId: 50,
    format: 'm4b',
    kind: 'audiobook',
    title: 'Dune',
    authors: [],
    seriesName: null,
    coverUrl: null,
    pageSource: null,
    pageCount: null,
    urls: ['/api/v1/audiobooks/5/playback-state'],
    bytesDone: 1,
    bytesTotal: 1,
    itemsDone: 1,
    itemsTotal: 1,
    status: 'complete',
    failure: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: '2026-01-01T00:00:00.000Z',
  }
}

function bodyOf(call: unknown[]): unknown {
  return JSON.parse((call[1] as RequestInit).body as string)
}

describe('flushOfflineQueue', () => {
  beforeEach(() => {
    setOfflineBackendForTests(createMemoryBackend())
    setOfflineCacheForTests(createMemoryCache())
    rememberOfflineUser(USER)
  })

  afterEach(() => {
    rememberOfflineUser(null)
    setOfflineCacheForTests(undefined)
  })

  it('does nothing until a user is signed in', async () => {
    rememberOfflineUser(null)
    await enqueueOfflineOp(USER, { type: 'progress', fileId: 1, write: { fileId: 1, percentage: 5 } })
    const send = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>()

    expect(await flushOfflineQueue(send)).toEqual({ sent: 0, remaining: 0, marksChanged: false })
    expect(send).not.toHaveBeenCalled()
  })

  it('sends positions with their stamp and keeps the saved one for offline use', async () => {
    await enqueueOfflineOp(USER, { type: 'progress', fileId: 1, write: { fileId: 1, percentage: 40, editedAt: '2026-01-01T00:00:00.000Z' } })
    const saved = { fileId: 1, percentage: 40, updatedAt: '2026-01-02T00:00:00.000Z' }
    const send = vi
      .fn<(path: string, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(json({ results: [{ fileId: 1, status: 'saved', progress: saved }] }))

    expect(await flushOfflineQueue(send)).toMatchObject({ sent: 1, remaining: 0 })
    expect(send).toHaveBeenCalledWith('/api/v1/reading-progress', expect.objectContaining({ method: 'PUT' }))
    expect(bodyOf(send.mock.calls[0]!)).toEqual({ writes: [{ fileId: 1, percentage: 40, editedAt: '2026-01-01T00:00:00.000Z' }] })
    expect(await readCachedJson('/api/v1/reading-progress?fileId=1')).toEqual({ items: [saved] })
    expect(await listQueuedOps(USER)).toEqual([])
  })

  it('stops at the first write the server cannot take and keeps the rest in order', async () => {
    await enqueueOfflineOp(USER, { type: 'session', fileId: 1, sessionId: 's1', body: '{}' })
    await enqueueOfflineOp(USER, { type: 'progress', fileId: 2, write: { fileId: 2, percentage: 1 } })
    await enqueueOfflineOp(USER, { type: 'session', fileId: 3, sessionId: 's3', body: '{}' })
    const send = vi
      .fn<(path: string, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))

    expect(await flushOfflineQueue(send)).toMatchObject({ sent: 1, remaining: 2 })
    expect((await listQueuedOps(USER)).map((entry) => entry.op.type)).toEqual(['progress', 'session'])
  })

  it('drops a write the server refuses for good', async () => {
    await enqueueOfflineOp(USER, { type: 'mark-delete', mark: 'bookmark', bookId: 3, fileId: 4, targetId: 9 })
    const send = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>().mockResolvedValue(new Response(null, { status: 404 }))

    expect(await flushOfflineQueue(send)).toMatchObject({ sent: 1, remaining: 0, marksChanged: true })
  })

  it('creates marks made offline and remembers their server ids', async () => {
    await enqueueOfflineOp(USER, { type: 'mark-create', mark: 'annotation', bookId: 3, fileId: 4, tempId: -5, body: { cfi: 'x' }, display: {} })
    const send = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>().mockResolvedValue(json({ id: 77 }, 201))
    const synced = vi.fn<(summary: SyncSummary) => void>()
    const stop = onOfflineSynced(synced)

    await flushOfflineQueue(send)
    stop()

    expect(send).toHaveBeenCalledWith('/api/v1/books/3/annotations', expect.objectContaining({ method: 'POST' }))
    expect(await resolveMarkId(-5)).toBe(77)
    expect(synced).toHaveBeenCalledWith({ sent: 1, remaining: 0, marksChanged: true })
  })

  it('leaves an audiobook position alone when another device listened further since', async () => {
    await enqueueOfflineOp(USER, {
      type: 'audio-position',
      bookId: 5,
      assetId: 'aud_1',
      positionMs: 1000,
      capturedAt: '2026-01-01T00:00:00.000Z',
      operationId: 'op',
      manifestRevision: 'rev',
    })
    const send = vi
      .fn<(path: string, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(json({ capturedAt: '2026-01-02T00:00:00.000Z', revision: 4 }))

    expect(await flushOfflineQueue(send)).toMatchObject({ sent: 1 })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('keeps a position whose server check was answered from the device, not the server', async () => {
    await enqueueOfflineOp(USER, {
      type: 'audio-position',
      bookId: 5,
      assetId: 'aud_1',
      positionMs: 1000,
      capturedAt: '2026-01-01T00:00:00.000Z',
      operationId: 'op',
      manifestRevision: 'rev',
    })
    const stored = new Response(JSON.stringify({ capturedAt: '2026-01-01T00:00:00.000Z', revision: 4 }), {
      headers: { 'Content-Type': 'application/json', 'X-BookOrbitPP-Offline': '1' },
    })
    const send = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>().mockResolvedValue(stored)

    expect(await flushOfflineQueue(send)).toMatchObject({ sent: 0, remaining: 1 })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('sends an audiobook position on top of the revision the server holds', async () => {
    await saveDownloadRecord(audiobookRecord())
    await enqueueOfflineOp(USER, {
      type: 'audio-position',
      bookId: 5,
      assetId: 'aud_1',
      positionMs: 1000,
      capturedAt: '2026-01-03T00:00:00.000Z',
      operationId: 'op',
      manifestRevision: 'rev',
    })
    const send = vi
      .fn<(path: string, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(json({ capturedAt: '2026-01-02T00:00:00.000Z', revision: 4 }))
      .mockResolvedValueOnce(json({ assetId: 'aud_1', positionMs: 1000, percentage: 30, capturedAt: '2026-01-03T00:00:00.000Z', revision: 5 }))

    await flushOfflineQueue(send)

    expect(bodyOf(send.mock.calls[1]!)).toMatchObject({ assetId: 'aud_1', positionMs: 1000, baseRevision: 4, operationId: 'op' })
    expect(await readCachedJson('/api/v1/audiobooks/5/playback-state')).toMatchObject({ revision: 5 })
    expect(await getDownloadRecord('5:50')).toMatchObject({ progress: 30, lastReadAt: '2026-01-03T00:00:00.000Z' })
  })
})
