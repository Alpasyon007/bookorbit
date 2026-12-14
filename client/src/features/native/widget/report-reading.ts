import type { BookDetail, CurrentlyReadingBook, CurrentlyReadingWidgetData } from '@bookorbit/types'
import { getFormatGroup, isAudioFormat } from '@bookorbit/types'
import { api } from '@/lib/api'
import { isBundledApp } from '../net/server-origin'
import { widgetPlugin, type BookOrbitWidgetPlugin, type WidgetBookKind, type WidgetBookReport, type WidgetReportSource } from './widget-plugin'

const CURRENTLY_READING_URL = '/api/v1/dashboard/widgets/currently-reading'
const OFFLINE_HEADER = 'X-BookOrbitPP-Offline'

export interface ReaderWidgetSource {
  bookId: number
  fileId: number
  fileFormat: string
  detail: BookDetail
  /** The reader's progress, 0..100, or null when this view does not track it. */
  percentage: number | null
}

export function widgetKind(format: string | null | undefined): WidgetBookKind {
  const normalized = (format ?? '').toLowerCase()
  if (isAudioFormat(normalized)) return 'audiobook'
  if (normalized === 'pdf') return 'pdf'
  if (getFormatGroup(normalized) === 'cbx') return 'comic'
  return 'ebook'
}

export function widgetReaderRoute(bookId: number, fileId: number | null, format: string | null): string {
  if (!fileId || !format) return `/book/${bookId}`
  return `/read/${bookId}/${fileId}?format=${encodeURIComponent(format.toLowerCase())}`
}

function thumbnailPath(bookId: number, version?: string | null): string {
  const base = `/api/v1/books/${bookId}/thumbnail`
  return version ? `${base}?t=${encodeURIComponent(version)}` : base
}

function fraction(percentage: number): number {
  return Math.min(1, Math.max(0, percentage / 100))
}

/** An audio primary file opens the audiobook view; otherwise the best readable file opens its reader. */
export function widgetBookFromCurrentlyReading(book: CurrentlyReadingBook): WidgetBookReport {
  const audioPrimary = book.fileId != null && book.fileFormat != null && isAudioFormat(book.fileFormat)
  const useReadFile = !audioPrimary && book.readFileId != null
  const fileId = useReadFile ? book.readFileId : book.fileId
  const format = useReadFile ? book.readFileFormat : book.fileFormat
  return {
    bookId: book.bookId,
    title: book.title,
    authors: book.authors,
    progress: fraction(book.progress),
    coverPath: book.hasCover ? thumbnailPath(book.bookId) : null,
    kind: fileId != null ? widgetKind(format) : 'ebook',
    readRoute: widgetReaderRoute(book.bookId, fileId, format),
    listenBookId: book.hasAudio ? book.bookId : null,
  }
}

/** A 0% reading is what an epub reader reports before it has loaded, so it is sent as unknown. */
export function widgetBookFromReader(source: ReaderWidgetSource): WidgetBookReport {
  const { bookId, fileId, fileFormat, detail, percentage } = source
  const kind = widgetKind(fileFormat)
  const hasAudio = kind === 'audiobook' || detail.files.some((file) => file.role === 'content' && file.format != null && isAudioFormat(file.format))
  return {
    bookId,
    title: detail.title,
    authors: detail.authors.map((author) => author.name),
    progress: percentage != null && percentage > 0 ? fraction(percentage) : null,
    coverPath: detail.coverSource ? thumbnailPath(bookId, detail.coverVersion) : null,
    kind,
    readRoute: widgetReaderRoute(bookId, fileId, fileFormat),
    listenBookId: hasAudio ? bookId : null,
  }
}

function appWidget(): BookOrbitWidgetPlugin | undefined {
  return isBundledApp() ? widgetPlugin() : undefined
}

function ignore(): void {
  // The widget is a convenience: a report it refuses changes nothing in the app.
}

/** Tells the home-screen widget about a book. Does nothing outside the Android app. */
export async function reportReading(book: WidgetBookReport, source: WidgetReportSource = 'reader'): Promise<void> {
  await appWidget()
    ?.update({ ...book, source })
    .catch(ignore)
}

/** Hands the server's currently-reading list to the widget: its first book, or nothing in progress. */
export async function reportCurrentlyReading(data: CurrentlyReadingWidgetData): Promise<void> {
  const plugin = appWidget()
  if (!plugin) return
  const top = data.books[0]
  const sent = top ? plugin.update({ ...widgetBookFromCurrentlyReading(top), source: 'home' }) : plugin.clear()
  await sent.catch(ignore)
}

/** Home in the app: asks the server what is in progress for the widget. A stored offline answer is not news, so it is skipped. */
export async function reportHomeReading(): Promise<void> {
  if (!appWidget()) return
  try {
    const response = await api(CURRENTLY_READING_URL)
    if (!response.ok || response.headers.get(OFFLINE_HEADER)) return
    await reportCurrentlyReading((await response.json()) as CurrentlyReadingWidgetData)
  } catch {
    ignore()
  }
}
