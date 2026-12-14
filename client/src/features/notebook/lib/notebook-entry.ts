import { READER_OPENABLE_FORMATS, type BookDetail, type NotebookBookLabel, type NotebookEntry, type NotebookEntryKind } from '@bookorbit/types'
import type { RouteLocationRaw } from 'vue-router'

export type NotebookKindFilter = NotebookEntryKind | 'all'

/** Ids are only unique within a kind, and a review borrows its book's id. */
export function notebookEntryKey(entry: Pick<NotebookEntry, 'kind' | 'id'>): string {
  return `${entry.kind}:${entry.id}`
}

/** The text a one-line excerpt quotes: a highlight's passage, otherwise what the reader wrote. */
export function notebookEntryExcerpt(entry: NotebookEntry): string {
  switch (entry.kind) {
    case 'highlight':
      return entry.text || entry.note || ''
    case 'journal':
      return entry.body
    case 'bookmark':
      return entry.note || entry.title
    case 'review':
      return entry.body
  }
}

/** The CFI an entry points at, for the formats the reader opens by location. */
function entryCfi(entry: NotebookEntry): string | null {
  return entry.kind === 'review' ? null : entry.cfi
}

/** The file Open in Book opens, as a notebook book label carries it. */
export type ReadableFile = Pick<NotebookBookLabel, 'readFileId' | 'readFileFormat'>

/** The primary readable file of a book page's detail, else any file the reader can open. */
export function readableFileOf(detail: Pick<BookDetail, 'files'> | null | undefined): ReadableFile {
  const openable = (detail?.files ?? []).filter((file) => file.format && READER_OPENABLE_FORMATS.has(file.format.toLowerCase()))
  const file = openable.find((candidate) => candidate.role === 'primary') ?? openable[0]
  return { readFileId: file?.id ?? null, readFileFormat: file?.format?.toLowerCase() ?? null }
}

/** The reader at a CFI when there is one, else at the reader's own last position. */
export function readerLocationAt(
  bookId: number,
  file: ReadableFile | undefined,
  cfi: string | null,
  options: { peek?: boolean } = {},
): RouteLocationRaw | null {
  if (!file?.readFileId || !file.readFileFormat) return null
  const query: Record<string, string> = { format: file.readFileFormat }
  if (cfi) query.cfi = cfi
  if (options.peek) query.mode = 'peek'
  return { name: 'reader', params: { bookId: String(bookId), fileId: String(file.readFileId) }, query }
}

/**
 * Opens the book's readable file at the entry's place. Only a highlight visit is a peek, matching the
 * annotations hub; audio positions stay with the book page, which owns the player.
 */
export function notebookReaderLocation(
  entry: NotebookEntry,
  book: ReadableFile | undefined,
  options: { peek?: boolean } = {},
): RouteLocationRaw | null {
  return readerLocationAt(entry.bookId, book, entryCfi(entry), { peek: options.peek === true && entry.kind === 'highlight' })
}

/** Merges a page's book labels into the map the list already holds, keeping identity when nothing is new. */
export function mergeBookLabels(
  current: Record<string, NotebookBookLabel>,
  incoming: Record<string, NotebookBookLabel>,
): Record<string, NotebookBookLabel> {
  const keys = Object.keys(incoming)
  if (keys.length === 0) return current
  return { ...current, ...incoming }
}
