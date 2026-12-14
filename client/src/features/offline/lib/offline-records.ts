import { offlineDb } from './offline-db'
import { isCurrentInstance } from './offline-native'
import { offlineUserId } from './offline-user'
import type { PageSource } from './offline-urls'

export type OfflineKind = 'ebook' | 'pdf' | 'comic' | 'audiobook'
/** `waiting`: the app holds the download until the server can be reached. `paused`: the app paused it. */
export type OfflineStatus = 'queued' | 'downloading' | 'waiting' | 'paused' | 'complete' | 'failed'
export type OfflineFailure = 'quota' | 'network' | 'server' | 'interrupted' | 'unsupported' | 'auth'

export interface OfflineDownloadRecord {
  /** `<bookId>:<fileId>`; an audiobook uses its first track's file id. */
  id: string
  userId: number
  bookId: number
  /** The file the reader route opens. */
  fileId: number
  /** The reader route's `format` query. */
  format: string
  kind: OfflineKind
  title: string
  authors: string[]
  seriesName: string | null
  coverUrl: string | null
  pageSource: PageSource | null
  pageCount: number | null
  /** Every cache entry this download wrote, so deleting it leaves nothing behind. */
  urls: string[]
  bytesDone: number
  bytesTotal: number | null
  itemsDone: number
  itemsTotal: number
  status: OfflineStatus
  failure: OfflineFailure | null
  createdAt: string
  completedAt: string | null
  /** In the app, the server instance the files came from. */
  instanceId?: string | null
  /** Last known reading or listening progress, 0 to 100. */
  progress?: number | null
  /** When the position last moved, on any device. */
  lastReadAt?: string | null
}

export function downloadId(bookId: number, fileId: number): string {
  return `${bookId}:${fileId}`
}

/** Still transferring or about to: anything a cancel applies to. */
export function isInFlight(status: OfflineStatus | null | undefined): boolean {
  return status === 'queued' || status === 'downloading' || status === 'waiting' || status === 'paused'
}

export function listDownloadRecords(): Promise<OfflineDownloadRecord[]> {
  return offlineDb().getAll<OfflineDownloadRecord>('downloads')
}

export function getDownloadRecord(id: string): Promise<OfflineDownloadRecord | undefined> {
  return offlineDb().get<OfflineDownloadRecord>('downloads', id)
}

export async function saveDownloadRecord(record: OfflineDownloadRecord): Promise<void> {
  await offlineDb().put('downloads', record)
}

export function deleteDownloadRecord(id: string): Promise<void> {
  return offlineDb().delete('downloads', id)
}

/** The completed download a reader can open for this file, if this user has one. */
export async function findCompleteDownload(fileId: number, userId: number | null): Promise<OfflineDownloadRecord | null> {
  try {
    const records = await listDownloadRecords()
    return (
      records.find(
        (record) =>
          record.fileId === fileId && record.status === 'complete' && (userId === null || record.userId === userId) && isCurrentInstance(record),
      ) ?? null
    )
  } catch {
    return null
  }
}

/** Downloads of the current server that stored this URL. */
export async function downloadIdsHolding(url: string): Promise<string[]> {
  try {
    return (await listDownloadRecords()).filter((record) => record.urls.includes(url) && isCurrentInstance(record)).map((record) => record.id)
  } catch {
    return []
  }
}

type RecordListener = (record: OfflineDownloadRecord) => void
const recordListeners = new Set<RecordListener>()

/** Told when a position saved elsewhere changed a stored record, so lists already on screen follow. */
export function onDownloadRecordChange(listener: RecordListener): () => void {
  recordListeners.add(listener)
  return () => recordListeners.delete(listener)
}

export type PositionTarget = { fileId: number } | { audiobookId: number }

export interface DownloadPosition {
  /** 0 to 100; left out keeps the last known value. */
  progress?: number | null
  at: string | null
}

function stamp(value: string | null | undefined): number {
  const parsed = value ? Date.parse(value) : NaN
  return Number.isFinite(parsed) ? parsed : 0
}

function targets(record: OfflineDownloadRecord, target: PositionTarget): boolean {
  if ('audiobookId' in target) return record.kind === 'audiobook' && record.bookId === target.audiobookId
  return record.kind !== 'audiobook' && record.fileId === target.fileId
}

/** Notes where the reader is in a downloaded book, for sorting and "continue" lists. An older position never replaces a newer one. */
export async function saveDownloadPosition(target: PositionTarget, position: DownloadPosition): Promise<void> {
  const userId = offlineUserId()
  if (userId === null) return
  let records: OfflineDownloadRecord[]
  try {
    records = await listDownloadRecords()
  } catch {
    return
  }
  for (const record of records) {
    if (record.userId !== userId || !isCurrentInstance(record) || !targets(record, target)) continue
    if (position.at !== null && stamp(position.at) < stamp(record.lastReadAt)) continue
    const progress = typeof position.progress === 'number' && Number.isFinite(position.progress) ? position.progress : (record.progress ?? null)
    const next: OfflineDownloadRecord = { ...record, progress, lastReadAt: position.at ?? record.lastReadAt ?? null }
    try {
      await saveDownloadRecord(next)
    } catch {
      continue
    }
    for (const listener of recordListeners) listener(next)
  }
}
