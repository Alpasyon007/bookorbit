import type { LocationQuery, RouteLocationRaw } from 'vue-router'

/**
 * Query keys the Requests page reads to open its search already filled in. Prefixed so they never
 * collide with the list's own filters or the release picker's `isbn`.
 */
export const REQUEST_PREFILL_QUERY = { title: 'requestTitle', author: 'requestAuthor', isbn: 'requestIsbn' } as const

export interface RequestPrefill {
  title?: string | null
  author?: string | null
  isbn?: string | null
}

export function requestPrefillRoute(prefill: RequestPrefill): RouteLocationRaw {
  const query: Record<string, string> = { tab: 'search' }
  for (const field of ['title', 'author', 'isbn'] as const) {
    const value = prefill[field]?.trim()
    if (value) query[REQUEST_PREFILL_QUERY[field]] = value
  }
  return { name: 'book-requests', query }
}

/** What a scan handed the Requests page, or null when it was opened some other way. */
export function readRequestPrefill(query: LocationQuery): RequestPrefill | null {
  const read = (key: string): string | null => {
    const value = query[key]
    const first = Array.isArray(value) ? value[0] : value
    return typeof first === 'string' && first.trim() ? first.trim() : null
  }
  const prefill = { title: read(REQUEST_PREFILL_QUERY.title), author: read(REQUEST_PREFILL_QUERY.author), isbn: read(REQUEST_PREFILL_QUERY.isbn) }
  return prefill.title || prefill.author || prefill.isbn ? prefill : null
}

/** The reader opened on a passage. Not Peek mode: the point is to carry on reading from the printed page. */
export function passageReaderRoute(target: { bookId: number; fileId: number; format: string }, cfi: string): RouteLocationRaw {
  return { name: 'reader', params: { bookId: target.bookId, fileId: target.fileId }, query: { format: target.format, cfi } }
}

export function bookDetailRoute(bookId: number): RouteLocationRaw {
  return { name: 'book-detail', params: { bookId } }
}
