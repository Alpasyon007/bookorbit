import type { AudiobookPlaybackState, ReadingProgressWriteResponse } from '@bookorbit/types'
import { api } from '@/lib/api'
import { isNetworkFailure, isOfflineAnswer, isServerUnavailable } from './offline-network'
import { rememberAudioState, rememberFileProgress } from './offline-progress'
import { listQueuedOps, rememberServerMarkId, removeQueuedOp, resolveMarkId, type MarkKind, type OfflineOp, type QueuedOp } from './offline-queue'
import { signedInOfflineUserId } from './offline-user'
import { audiobookStateUrl } from './offline-urls'

type Sender = (path: string, init?: RequestInit) => Promise<Response>

/** `sent`: done with, drop it. `retry`: the server is out of reach, stop and keep the rest in order. */
type Outcome = 'sent' | 'retry'

export interface SyncSummary {
  sent: number
  remaining: number
  marksChanged: boolean
}

const syncListeners = new Set<(summary: SyncSummary) => void>()

/** Told after a sync sent something, so an open reader can reload the marks it shows. */
export function onOfflineSynced(listener: (summary: SyncSummary) => void): () => void {
  syncListeners.add(listener)
  return () => syncListeners.delete(listener)
}

function json(method: string, body: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

function settle(response: Response): Outcome {
  // A 4xx will not change on a second try (the book or the mark is gone, or access was revoked).
  return isServerUnavailable(response.status) || isOfflineAnswer(response) ? 'retry' : 'sent'
}

function markPath(mark: MarkKind, bookId: number, id?: number): string {
  const base =
    mark === 'audio-bookmark'
      ? `/api/v1/audiobooks/${bookId}/bookmarks`
      : `/api/v1/books/${bookId}/${mark === 'bookmark' ? 'bookmarks' : 'annotations'}`
  return id === undefined ? base : `${base}/${id}`
}

async function sendProgress(send: Sender, op: Extract<OfflineOp, { type: 'progress' }>): Promise<Outcome> {
  const response = await send('/api/v1/reading-progress', { ...json('PUT', { writes: [op.write] }) })
  if (response.ok && !isOfflineAnswer(response)) {
    const body = (await response.json().catch(() => null)) as ReadingProgressWriteResponse | null
    const progress = body?.results?.[0]?.progress
    if (progress) await rememberFileProgress(progress).catch(() => {})
  }
  return settle(response)
}

async function readAudioState(send: Sender, bookId: number): Promise<AudiobookPlaybackState | null | 'retry'> {
  const response = await send(audiobookStateUrl(bookId))
  // The device's own stored state is not the server's: comparing against it would drop the write.
  if (isServerUnavailable(response.status) || isOfflineAnswer(response)) return 'retry'
  if (!response.ok) return null
  return ((await response.json().catch(() => null)) as AudiobookPlaybackState | null) ?? null
}

async function sendAudioPosition(send: Sender, op: Extract<OfflineOp, { type: 'audio-position' }>): Promise<Outcome> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const server = await readAudioState(send, op.bookId)
    if (server === 'retry') return 'retry'
    // Another device listened further since: its place wins, as the player does online.
    if (server && Date.parse(server.capturedAt) >= Date.parse(op.capturedAt)) return 'sent'
    const response = await send(
      audiobookStateUrl(op.bookId),
      json('PUT', {
        assetId: op.assetId,
        positionMs: op.positionMs,
        capturedAt: op.capturedAt,
        operationId: op.operationId,
        baseRevision: server?.revision ?? 0,
        manifestRevision: op.manifestRevision,
      }),
    )
    if (response.status === 409) continue
    if (response.ok && !isOfflineAnswer(response)) {
      const saved = (await response.json().catch(() => null)) as AudiobookPlaybackState | null
      await rememberAudioState(op.bookId, saved).catch(() => {})
    }
    return settle(response)
  }
  return 'sent'
}

async function sendMark(send: Sender, op: Extract<OfflineOp, { type: 'mark-create' | 'mark-update' | 'mark-delete' }>): Promise<Outcome> {
  if (op.type === 'mark-create') {
    const response = await send(markPath(op.mark, op.bookId), json('POST', op.body))
    if (response.ok) {
      const created = (await response.json().catch(() => null)) as { id?: number } | null
      if (typeof created?.id === 'number') await rememberServerMarkId(op.tempId, created.id)
    }
    return settle(response)
  }
  const targetId = await resolveMarkId(op.targetId)
  // A mark whose offline create the server refused has no row to change.
  if (targetId < 0) return 'sent'
  if (op.type === 'mark-update') return settle(await send(markPath(op.mark, op.bookId, targetId), json('PATCH', op.patch)))
  return settle(await send(markPath(op.mark, op.bookId, targetId), { method: 'DELETE' }))
}

async function sendOne(send: Sender, op: OfflineOp): Promise<Outcome> {
  switch (op.type) {
    case 'progress':
      return sendProgress(send, op)
    case 'audio-position':
      return sendAudioPosition(send, op)
    case 'session':
      return settle(
        await send(`/api/v1/books/files/${op.fileId}/sessions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: op.body }),
      )
    default:
      return sendMark(send, op)
  }
}

let running: Promise<SyncSummary> | null = null

/**
 * Sends the signed-in user's waiting writes in the order they were made. Stops at the first one the
 * server cannot take right now, so later writes never overtake earlier ones.
 */
export function flushOfflineQueue(send: Sender = api): Promise<SyncSummary> {
  running ??= runFlush(send).finally(() => {
    running = null
  })
  return running
}

async function runFlush(send: Sender): Promise<SyncSummary> {
  const userId = signedInOfflineUserId()
  if (userId === null) return { sent: 0, remaining: 0, marksChanged: false }
  let entries: QueuedOp[]
  try {
    entries = await listQueuedOps(userId)
  } catch {
    return { sent: 0, remaining: 0, marksChanged: false }
  }
  let sent = 0
  let marksChanged = false
  for (const entry of entries) {
    let outcome: Outcome
    try {
      outcome = await sendOne(send, entry.op)
    } catch (error) {
      if (isNetworkFailure(error)) break
      // Anything else is a bug in this write, not in the connection: drop it rather than block the queue.
      outcome = 'sent'
    }
    if (outcome === 'retry') break
    await removeQueuedOp(entry.seq!)
    sent += 1
    if (entry.op.type.startsWith('mark-')) marksChanged = true
  }
  const summary = { sent, remaining: entries.length - sent, marksChanged }
  if (sent > 0) for (const listener of syncListeners) listener(summary)
  return summary
}
