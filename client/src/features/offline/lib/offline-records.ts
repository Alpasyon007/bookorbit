import { offlineDb } from './offline-db'
import type { PageSource } from './offline-urls'

export type OfflineKind = 'ebook' | 'pdf' | 'comic' | 'audiobook'
export type OfflineStatus = 'queued' | 'downloading' | 'complete' | 'failed'
export type OfflineFailure = 'quota' | 'network' | 'server' | 'interrupted' | 'unsupported'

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
}

export function downloadId(bookId: number, fileId: number): string {
  return `${bookId}:${fileId}`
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
    return records.find((record) => record.fileId === fileId && record.status === 'complete' && (userId === null || record.userId === userId)) ?? null
  } catch {
    return null
  }
}
