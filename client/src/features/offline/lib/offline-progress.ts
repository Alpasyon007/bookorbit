import type { AudiobookPlaybackState, ReadingProgressEntry, ReadingProgressListResponse, ReadingProgressWrite } from '@bookorbit/types'
import { flattenReadingProgress, type FlatReadingProgress } from '@/lib/reading-progress'
import { readCachedJson, writeCachedJson } from './offline-cache'
import { serverNowIso } from './offline-network'
import { enqueueOfflineOp, listQueuedOps } from './offline-queue'
import { downloadIdsHolding, saveDownloadPosition } from './offline-records'
import { offlineUserId } from './offline-user'
import { audiobookStateUrl, fileProgressUrl } from './offline-urls'

/** Queues a reading position for when the server is back. False when no user is known on this device. */
export async function queueProgressWrite(write: ReadingProgressWrite): Promise<boolean> {
  const userId = offlineUserId()
  if (userId === null) return false
  try {
    // Stamped with when the reader moved: a position another device saves later still wins.
    const editedAt = write.editedAt ?? serverNowIso()
    await enqueueOfflineOp(userId, { type: 'progress', fileId: write.fileId, write: { ...write, editedAt } })
    await saveDownloadPosition({ fileId: write.fileId }, { progress: write.percentage, at: editedAt })
    return true
  } catch {
    return false
  }
}

async function pendingWrites(fileId: number): Promise<ReadingProgressWrite[]> {
  const userId = offlineUserId()
  if (userId === null) return []
  try {
    return (await listQueuedOps(userId)).flatMap((entry) => (entry.op.type === 'progress' && entry.op.fileId === fileId ? [entry.op.write] : []))
  } catch {
    return []
  }
}

function stampOf(value: string | null | undefined): number {
  const parsed = value ? Date.parse(value) : NaN
  return Number.isFinite(parsed) ? parsed : 0
}

function emptyProgress(fileId: number): FlatReadingProgress {
  return flattenReadingProgress({ fileId, percentage: 0, updatedAt: null } as ReadingProgressEntry)
}

/** Lays the positions still waiting to be sent over what the server last said, where they are newer. */
export async function withPendingProgress(fileId: number, base: FlatReadingProgress | null): Promise<FlatReadingProgress | null> {
  const writes = await pendingWrites(fileId)
  if (writes.length === 0) return base
  const merged: FlatReadingProgress = { ...(base ?? emptyProgress(fileId)) }
  for (const write of writes) {
    const editedAt = write.editedAt ?? null
    const stamp = stampOf(editedAt)
    if (write.kind === 'narration') {
      if (stamp <= stampOf(merged.narrationUpdatedAt)) continue
      merged.positionSeconds = write.narration?.seconds ?? merged.positionSeconds
      merged.mediaOverlayFragment = write.narration?.fragment ?? merged.mediaOverlayFragment
      merged.mediaOverlaySectionIndex = write.narration?.sectionIndex ?? merged.mediaOverlaySectionIndex
      merged.narrationUpdatedAt = editedAt
    } else {
      if (stamp <= stampOf(merged.textUpdatedAt ?? merged.updatedAt)) continue
      merged.cfi = write.text?.cfi ?? null
      merged.pageNumber = write.text?.page ?? null
      merged.koboLocationSource = write.kobo?.source ?? null
      merged.koboLocationType = write.kobo?.type ?? null
      merged.koboLocationValue = write.kobo?.value ?? null
      merged.koboContentSourceProgressPercent = write.kobo?.contentPercent ?? null
      merged.koreaderProgress = write.koreader ?? null
      merged.textUpdatedAt = editedAt
    }
    merged.percentage = write.percentage
    merged.updatedAt = editedAt
  }
  return merged
}

/** The position to open at offline: the one saved with the download or since, plus anything still queued. */
export async function offlineFileProgress(fileId: number): Promise<FlatReadingProgress | null> {
  const cached = await readCachedJson<ReadingProgressListResponse>(fileProgressUrl(fileId))
  const entry = cached?.items?.[0]
  return withPendingProgress(fileId, entry ? flattenReadingProgress(entry) : null)
}

/** Keeps a downloaded file's position current, so it opens where the reader left it even offline. */
export async function rememberFileProgress(entry: ReadingProgressEntry): Promise<void> {
  try {
    await writeCachedJson(fileProgressUrl(entry.fileId), { items: [entry] } satisfies ReadingProgressListResponse)
  } catch {
    // The download's own copy stays; it is only older.
  }
  await saveDownloadPosition({ fileId: entry.fileId }, { progress: entry.percentage, at: entry.updatedAt })
}

/**
 * Keeps a downloaded audiobook's resume point current from what the server answered, so it
 * reopens there offline. Books that are not downloaded keep nothing.
 */
export async function rememberAudioState(bookId: number, state: AudiobookPlaybackState | null): Promise<void> {
  if (!state) return
  const url = audiobookStateUrl(bookId)
  if ((await downloadIdsHolding(url)).length === 0) return
  try {
    await writeCachedJson(url, state)
  } catch {
    // The download's own copy stays; it is only older.
  }
  await saveDownloadPosition({ audiobookId: bookId }, { progress: state.percentage, at: state.capturedAt })
}

export interface AudioPositionWrite {
  bookId: number
  assetId: string
  positionMs: number
  capturedAt: string
  operationId: string
  manifestRevision: string
  /** The book's progress, for the resume point a reopened player reads offline. */
  percentage?: number
}

/**
 * Queues an audiobook position the player could not send, and makes it the resume point the
 * player reads from `/playback-state` while offline.
 */
export async function queueAudioPosition(write: AudioPositionWrite): Promise<boolean> {
  const userId = offlineUserId()
  if (userId === null) return false
  try {
    const { percentage, ...op } = write
    await enqueueOfflineOp(userId, { type: 'audio-position', ...op })
    const previous = await readCachedJson<Record<string, unknown>>(audiobookStateUrl(write.bookId))
    if (previous) {
      await writeCachedJson(audiobookStateUrl(write.bookId), {
        ...previous,
        assetId: write.assetId,
        positionMs: write.positionMs,
        capturedAt: write.capturedAt,
        ...(percentage === undefined ? {} : { percentage }),
      })
    }
    await saveDownloadPosition({ audiobookId: write.bookId }, { progress: percentage, at: write.capturedAt })
    return true
  } catch {
    return false
  }
}

/** Queues a finished reading session the server could not take; its id makes a resend harmless. */
export async function queueReadingSession(fileId: number, sessionId: string, body: string): Promise<boolean> {
  const userId = offlineUserId()
  if (userId === null) return false
  try {
    await enqueueOfflineOp(userId, { type: 'session', fileId, sessionId, body })
    return true
  } catch {
    return false
  }
}
