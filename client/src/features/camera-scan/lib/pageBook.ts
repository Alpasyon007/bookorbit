import type { BookCard, BookDetail } from '@bookorbit/types'

/** The book a photographed page is looked up in, with the EPUB file the locator reads. */
export interface PageBook {
  bookId: number
  fileId: number
  format: string
  title: string | null
  authors: string[]
  hasCover: boolean
  coverVersion: string | null
}

/** The page locator reads EPUB and KEPUB files only. */
const LOCATABLE_FORMATS = new Set(['epub', 'kepub'])

type BookFile = { id: number; format: string | null; role: string }

/** The book's primary file when the locator can read it, else its first content file it can. */
export function locatableFile(files: readonly BookFile[]): { id: number; format: string } | null {
  const readable = files.filter(
    (file) => (file.role === 'primary' || file.role === 'content') && file.format !== null && LOCATABLE_FORMATS.has(file.format.toLowerCase()),
  )
  const file = readable.find((candidate) => candidate.role === 'primary') ?? readable[0]
  return file?.format ? { id: file.id, format: file.format } : null
}

export function pageBookFromCard(card: BookCard): PageBook | null {
  const file = locatableFile(card.files)
  if (!file) return null
  return {
    bookId: card.id,
    fileId: file.id,
    format: file.format,
    title: card.title,
    authors: card.authors,
    hasCover: card.hasCover,
    coverVersion: card.coverVersion,
  }
}

export function pageBookFromDetail(detail: BookDetail): PageBook | null {
  const file = locatableFile(detail.files)
  if (!file) return null
  return {
    bookId: detail.id,
    fileId: file.id,
    format: file.format,
    title: detail.title,
    authors: detail.authors.map((author) => author.name),
    hasCover: detail.coverMedia.length > 0,
    coverVersion: detail.coverVersion,
  }
}
