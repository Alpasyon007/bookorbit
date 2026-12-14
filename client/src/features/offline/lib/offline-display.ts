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

/** Reading progress as a whole percent, or null when the book was never opened. */
export function readingPercent(record: Pick<OfflineDownloadRecord, 'progress'>): number | null {
  const value = record.progress
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.max(0, Math.min(100, Math.round(value)))
}

function fold(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
}

/** Whether every word of the query appears in the title, an author or the series. */
export function matchesDownloadQuery(record: Pick<OfflineDownloadRecord, 'title' | 'authors' | 'seriesName'>, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const haystack = fold([record.title, ...record.authors, record.seriesName ?? ''].join(' '))
  return words.every((word) => haystack.includes(word))
}

export type DownloadSort = 'progress' | 'recent' | 'size' | 'title'

function stamp(value: string | null | undefined): number {
  const parsed = value ? Date.parse(value) : NaN
  return Number.isFinite(parsed) ? parsed : 0
}

/** When the book was last read, or else when it arrived on the device. */
export function lastActivity(record: Pick<OfflineDownloadRecord, 'lastReadAt' | 'completedAt' | 'createdAt'>): number {
  return stamp(record.lastReadAt) || stamp(record.completedAt) || stamp(record.createdAt)
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

/**
 * `progress`: books being read first, furthest along first, then unopened ones, finished ones last.
 * `recent`: last read or downloaded first. `size`: largest first. `title`: alphabetical.
 */
export function sortDownloads<T extends OfflineDownloadRecord>(records: readonly T[], sort: DownloadSort): T[] {
  const copy = [...records]
  if (sort === 'title') return copy.sort((a, b) => collator.compare(a.title, b.title))
  if (sort === 'size') return copy.sort((a, b) => b.bytesDone - a.bytesDone || collator.compare(a.title, b.title))
  if (sort === 'recent') return copy.sort((a, b) => lastActivity(b) - lastActivity(a))
  const rank = (record: T): number => {
    const percent = readingPercent(record)
    if (percent === null || percent === 0) return 1
    return percent >= 100 ? 2 : 0
  }
  return copy.sort((a, b) => rank(a) - rank(b) || (readingPercent(b) ?? 0) - (readingPercent(a) ?? 0) || lastActivity(b) - lastActivity(a))
}

/** Downloaded books worth picking up again: started and not finished, most recently read first. */
export function continueFromDownloads<T extends OfflineDownloadRecord>(records: readonly T[], limit = 12): T[] {
  return records
    .filter((record) => {
      const percent = readingPercent(record)
      return record.status === 'complete' && percent !== null && percent > 0 && percent < 100
    })
    .sort((a, b) => lastActivity(b) - lastActivity(a))
    .slice(0, limit)
}
