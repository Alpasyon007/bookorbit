import type { RouteLocationRaw } from 'vue-router'

export const NOTEBOOK_ROUTE = 'notebook'
export const NOTEBOOK_BOOK_ROUTE = 'notebook-book'

export const NOTEBOOK_VIEWS = ['entries', 'books', 'review', 'on-this-day', 'trash'] as const
export type NotebookView = (typeof NOTEBOOK_VIEWS)[number]

export const BOOK_NOTEBOOK_SECTIONS = ['all', 'highlights', 'notes', 'bookmarks', 'journal', 'review'] as const
export type BookNotebookSection = (typeof BOOK_NOTEBOOK_SECTIONS)[number]

function firstText(value: unknown): string | null {
  if (Array.isArray(value)) return firstText(value[0])
  return typeof value === 'string' ? value : null
}

export function normalizeNotebookView(value: unknown): NotebookView {
  const text = firstText(value)
  return (NOTEBOOK_VIEWS as readonly string[]).includes(text ?? '') ? (text as NotebookView) : 'entries'
}

export function normalizeBookNotebookSection(value: unknown): BookNotebookSection {
  const text = firstText(value)
  return (BOOK_NOTEBOOK_SECTIONS as readonly string[]).includes(text ?? '') ? (text as BookNotebookSection) : 'all'
}

export function notebookLocation(view: NotebookView = 'entries'): RouteLocationRaw {
  return view === 'entries' ? { name: NOTEBOOK_ROUTE } : { name: NOTEBOOK_ROUTE, query: { view } }
}

export function notebookBookLocation(bookId: number, section: BookNotebookSection = 'all'): RouteLocationRaw {
  const params = { bookId: String(bookId) }
  return section === 'all' ? { name: NOTEBOOK_BOOK_ROUTE, params } : { name: NOTEBOOK_BOOK_ROUTE, params, query: { section } }
}
