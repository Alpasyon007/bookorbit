import { offlineCopyOf } from './offline-files'
import {
  createTempMarkId,
  enqueueOfflineOp,
  listQueuedOps,
  marksSnapshotKey,
  readSnapshot,
  resolveMarkId,
  writeSnapshot,
  type MarkKind,
  type OfflineOp,
} from './offline-queue'
import { offlineUserId } from './offline-user'

type WithId = { id: number }

/** Keeps the list a reader loaded for a downloaded file, so it can show it again without a connection. */
export async function rememberMarks(mark: MarkKind, bookId: number, fileId: number, list: readonly WithId[]): Promise<void> {
  const userId = offlineUserId()
  if (userId === null || !(await offlineCopyOf(fileId))) return
  await writeSnapshot(marksSnapshotKey(userId, mark, bookId, fileId), list)
}

function touches(op: OfflineOp, mark: MarkKind, bookId: number, fileId: number): boolean {
  return (
    (op.type === 'mark-create' || op.type === 'mark-update' || op.type === 'mark-delete') &&
    op.mark === mark &&
    op.bookId === bookId &&
    op.fileId === fileId
  )
}

/**
 * The marks to show while offline: the last list seen for this file with the changes still
 * waiting to be sent laid over it. Null when this device knows nothing about the file's marks.
 */
export async function offlineMarkList<T extends WithId>(mark: MarkKind, bookId: number, fileId: number): Promise<T[] | null> {
  const userId = offlineUserId()
  if (userId === null) return null
  const snapshot = await readSnapshot<T[]>(marksSnapshotKey(userId, mark, bookId, fileId))
  let pending: OfflineOp[] = []
  try {
    pending = (await listQueuedOps(userId)).map((entry) => entry.op).filter((op) => touches(op, mark, bookId, fileId))
  } catch {
    pending = []
  }
  if (!snapshot && pending.length === 0) return null
  let list: T[] = [...(snapshot ?? [])]
  for (const op of pending) {
    if (op.type === 'mark-create') list.push({ ...op.display, id: op.tempId } as T)
    else if (op.type === 'mark-update') list = list.map((item) => (item.id === op.targetId ? ({ ...item, ...op.patch } as T) : item))
    else if (op.type === 'mark-delete') list = list.filter((item) => item.id !== op.targetId)
  }
  return list
}

/** Queues a new mark; resolves to what the reader should show, with a temporary negative id. */
export async function queueMarkCreate<T extends WithId>(
  mark: MarkKind,
  bookId: number,
  fileId: number,
  body: Record<string, unknown>,
  display: Omit<T, 'id'>,
): Promise<T | null> {
  const userId = offlineUserId()
  if (userId === null) return null
  const tempId = createTempMarkId()
  try {
    await enqueueOfflineOp(userId, { type: 'mark-create', mark, bookId, fileId, tempId, body, display: display as Record<string, unknown> })
  } catch {
    return null
  }
  return { ...display, id: tempId } as T
}

export async function queueMarkUpdate(mark: MarkKind, bookId: number, fileId: number, id: number, patch: Record<string, unknown>): Promise<boolean> {
  const userId = offlineUserId()
  if (userId === null) return false
  try {
    await enqueueOfflineOp(userId, { type: 'mark-update', mark, bookId, fileId, targetId: await resolveMarkId(id), patch })
    return true
  } catch {
    return false
  }
}

export async function queueMarkDelete(mark: MarkKind, bookId: number, fileId: number, id: number): Promise<boolean> {
  const userId = offlineUserId()
  if (userId === null) return false
  try {
    const resolved = await resolveMarkId(id)
    // A mark still waiting to be created is cancelled under its temporary id.
    await enqueueOfflineOp(userId, { type: 'mark-delete', mark, bookId, fileId, targetId: resolved < 0 ? id : resolved })
    return true
  } catch {
    return false
  }
}
