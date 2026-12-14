import type { ReadingProgressWrite } from '@bookorbit/types'
import { offlineDb } from './offline-db'
import { currentInstanceId, isCurrentInstance } from './offline-native'

export type MarkKind = 'bookmark' | 'annotation' | 'audio-bookmark'

export type OfflineOp =
  | { type: 'progress'; fileId: number; write: ReadingProgressWrite }
  | {
      type: 'audio-position'
      bookId: number
      assetId: string
      positionMs: number
      capturedAt: string
      operationId: string
      manifestRevision: string
    }
  | { type: 'session'; fileId: number; sessionId: string; body: string }
  | {
      type: 'mark-create'
      mark: MarkKind
      bookId: number
      fileId: number
      tempId: number
      /** What the server is sent. */
      body: Record<string, unknown>
      /** What the reader shows until then. */
      display: Record<string, unknown>
    }
  | { type: 'mark-update'; mark: MarkKind; bookId: number; fileId: number; targetId: number; patch: Record<string, unknown> }
  | { type: 'mark-delete'; mark: MarkKind; bookId: number; fileId: number; targetId: number }

export interface QueuedOp {
  seq?: number
  userId: number
  /** In the app, the server the write is for: user ids of two servers can match. */
  instanceId?: string | null
  createdAt: string
  op: OfflineOp
}

type Listener = () => void
const listeners = new Set<Listener>()

/** Told after every change to the queue, so counters and lists stay current. */
export function onOfflineQueueChange(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notify() {
  for (const listener of listeners) listener()
}

export async function listQueuedOps(userId?: number | null): Promise<QueuedOp[]> {
  const all = await offlineDb().getAll<QueuedOp>('queue')
  return all.filter((entry) => (userId == null || entry.userId === userId) && isCurrentInstance(entry)).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
}

export async function removeQueuedOp(seq: number): Promise<void> {
  await offlineDb().delete('queue', seq)
  notify()
}

async function replaceQueuedOp(entry: QueuedOp): Promise<void> {
  await offlineDb().put('queue', entry)
}

function sameTarget(a: OfflineOp, b: OfflineOp): boolean {
  if (a.type === 'progress' && b.type === 'progress') return a.fileId === b.fileId && (a.write.kind ?? 'text') === (b.write.kind ?? 'text')
  if (a.type === 'audio-position' && b.type === 'audio-position') return a.bookId === b.bookId
  return false
}

/**
 * Adds a write, folding it into what is already waiting: a newer position replaces the older one,
 * an edit to a mark made offline goes into its pending create, and deleting such a mark cancels it.
 */
export async function enqueueOfflineOp(userId: number, op: OfflineOp): Promise<void> {
  const db = offlineDb()
  const pending = await listQueuedOps(userId)

  if (op.type === 'progress' || op.type === 'audio-position') {
    for (const entry of pending) {
      if (sameTarget(entry.op, op)) await db.delete('queue', entry.seq!)
    }
  }

  if (op.type === 'mark-update') {
    const create = pending.find((entry) => entry.op.type === 'mark-create' && entry.op.mark === op.mark && entry.op.tempId === op.targetId)
    if (create && create.op.type === 'mark-create') {
      await replaceQueuedOp({
        ...create,
        op: { ...create.op, body: { ...create.op.body, ...op.patch }, display: { ...create.op.display, ...op.patch } },
      })
      notify()
      return
    }
    const update = pending.find((entry) => entry.op.type === 'mark-update' && entry.op.mark === op.mark && entry.op.targetId === op.targetId)
    if (update && update.op.type === 'mark-update') {
      await replaceQueuedOp({ ...update, op: { ...update.op, patch: { ...update.op.patch, ...op.patch } } })
      notify()
      return
    }
  }

  if (op.type === 'mark-delete') {
    let cancelledCreate = false
    for (const entry of pending) {
      const queued = entry.op
      const targetsMark =
        (queued.type === 'mark-update' || queued.type === 'mark-delete') && queued.mark === op.mark && queued.targetId === op.targetId
      const createsMark = queued.type === 'mark-create' && queued.mark === op.mark && queued.tempId === op.targetId
      if (targetsMark || createsMark) await db.delete('queue', entry.seq!)
      if (createsMark) cancelledCreate = true
    }
    if (cancelledCreate) {
      notify()
      return
    }
  }

  await db.put('queue', { userId, instanceId: currentInstanceId(), createdAt: new Date().toISOString(), op } satisfies QueuedOp)
  notify()
}

/** An id for a mark made offline: negative, so it can never meet a server id. */
export function createTempMarkId(): number {
  return -(Date.now() * 1000 + Math.floor(Math.random() * 1000))
}

const ID_MAP_KEY = 'mark-ids'

/** Server ids given to marks created offline, so a later edit of the temporary id reaches the right row. */
export async function rememberServerMarkId(tempId: number, serverId: number): Promise<void> {
  const map = (await offlineDb().get<Record<string, number>>('snapshots', ID_MAP_KEY)) ?? {}
  map[String(tempId)] = serverId
  await offlineDb().put('snapshots', map, ID_MAP_KEY)
}

export async function resolveMarkId(id: number): Promise<number> {
  if (id >= 0) return id
  try {
    const map = await offlineDb().get<Record<string, number>>('snapshots', ID_MAP_KEY)
    return map?.[String(id)] ?? id
  } catch {
    return id
  }
}

export async function readSnapshot<T>(key: string): Promise<T | null> {
  try {
    return (await offlineDb().get<T>('snapshots', key)) ?? null
  } catch {
    return null
  }
}

export async function writeSnapshot(key: string, value: unknown): Promise<void> {
  try {
    await offlineDb().put('snapshots', value, key)
  } catch {
    // A missing snapshot only means the offline view starts from the download's copy.
  }
}

export function marksSnapshotKey(userId: number, mark: MarkKind, bookId: number, fileId: number): string {
  return `marks:${userId}:${mark}:${bookId}:${fileId}`
}
