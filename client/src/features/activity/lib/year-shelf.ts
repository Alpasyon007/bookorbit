import type { FinishedBook } from '@bookorbit/types'

export interface ShelfSpine {
  key: string
  book: FinishedBook
  title: string
  width: number
  height: number
  /** Turn from the accent colour, so the shelf reads as many books in one palette. */
  hue: number
}

const HUES = [0, 40, -40, 80, 150, -90, 20, 200]
const USUAL_PAGES = 300

function hash(text: string): number {
  let value = 7
  for (const char of text) value = (value * 31 + char.codePointAt(0)!) >>> 0
  return value
}

/** The year's finished books as spines, oldest first; a thicker book has a thicker spine. */
export function shelfSpines(books: readonly FinishedBook[], untitled: string): ShelfSpine[] {
  return [...books].reverse().map((book, index) => {
    const title = book.title?.trim() || untitled
    const seed = hash(title)
    const pages = Math.min(1200, Math.max(60, book.pageCount ?? USUAL_PAGES))
    return {
      key: `${book.bookId ?? 'gone'}:${book.endedOn}:${index}`,
      book,
      title,
      width: Math.round(20 + Math.sqrt(pages / 1200) * 22),
      height: 92 + (seed % 5) * 7,
      hue: HUES[seed % HUES.length]!,
    }
  })
}

/** Pages across the books that say how long they are; null when none does. */
export function pagesFinished(books: readonly FinishedBook[]): number | null {
  const counted = books.filter((book) => (book.pageCount ?? 0) > 0)
  return counted.length > 0 ? counted.reduce((sum, book) => sum + book.pageCount!, 0) : null
}
