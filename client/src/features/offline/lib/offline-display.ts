import type { RouteLocationRaw } from 'vue-router'
import type { DownloadProgress } from '../composables/useOfflineDownloads'
import type { OfflineDownloadRecord } from './offline-records'

/** Whole percent done, from bytes when the size is known and from items (pages, tracks) otherwise. */
export function downloadPercent(record: OfflineDownloadRecord, live?: DownloadProgress | null): number {
  const bytesDone = live?.bytesDone ?? record.bytesDone
  const bytesTotal = live?.bytesTotal ?? record.bytesTotal
  const itemsDone = live?.itemsDone ?? record.itemsDone
  const itemsTotal = live?.itemsTotal ?? record.itemsTotal
  const ratio = bytesTotal && bytesTotal > 0 ? bytesDone / bytesTotal : itemsTotal > 0 ? itemsDone / itemsTotal : 0
  return Math.max(0, Math.min(100, Math.floor(ratio * 100)))
}

export function readerRouteFor(record: Pick<OfflineDownloadRecord, 'bookId' | 'fileId' | 'format'>): RouteLocationRaw {
  return { name: 'reader', params: { bookId: record.bookId, fileId: record.fileId }, query: { format: record.format } }
}
