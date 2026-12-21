import type {
  NotebookBooksResponse,
  NotebookEntriesResponse,
  NotebookEntryKind,
  NotebookOnThisDayResponse,
  NotebookOverview,
  NotebookReviewResponse,
  NotebookSort,
  NotebookTrashResponse,
} from '@bookorbit/types'
import { apiJson } from '@/lib/api-json'

const BASE = '/api/v1/bookorbitpp/notebook'
const TRASH = '/api/v1/notebook/trash'
const LOAD_FAILED = 'bookorbitpp.notebook.errors.load'

/** The filters every entry route shares. A `false` boolean is the same as leaving it out. */
export interface NotebookFilterParams {
  starred?: boolean
  colors?: string[]
  hasNote?: boolean
  approximate?: boolean
  origins?: string[]
  bookId?: number
  q?: string
}

export interface NotebookEntriesParams extends NotebookFilterParams {
  kinds?: NotebookEntryKind[]
  sort?: NotebookSort
  cursor?: string | null
  limit?: number
}

type QueryValue = string | number | boolean | readonly string[] | null | undefined

/** Drops empty values so the server sees only the filters that are on. */
export function notebookQueryString(params: Record<string, QueryValue>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === false) continue
    if (Array.isArray(value)) {
      if (value.length > 0) search.set(key, value.join(','))
      continue
    }
    const text = String(value).trim()
    if (text !== '') search.set(key, text)
  }
  const query = search.toString()
  return query ? `?${query}` : ''
}

function filterQuery(params: NotebookFilterParams): Record<string, QueryValue> {
  return {
    starred: params.starred,
    colors: params.colors,
    hasNote: params.hasNote,
    approximate: params.approximate,
    origins: params.origins,
    bookId: params.bookId,
    q: params.q,
  }
}

export function fetchNotebookEntries(params: NotebookEntriesParams): Promise<NotebookEntriesResponse> {
  const query = notebookQueryString({ ...filterQuery(params), kinds: params.kinds, sort: params.sort, cursor: params.cursor, limit: params.limit })
  return apiJson<NotebookEntriesResponse>(`${BASE}/entries${query}`, undefined, LOAD_FAILED)
}

export function fetchNotebookOverview(params: NotebookFilterParams): Promise<NotebookOverview> {
  return apiJson<NotebookOverview>(`${BASE}/overview${notebookQueryString(filterQuery(params))}`, undefined, LOAD_FAILED)
}

export function fetchNotebookBooks(params: { q?: string; cursor?: string | null; limit?: number }): Promise<NotebookBooksResponse> {
  return apiJson<NotebookBooksResponse>(`${BASE}/books${notebookQueryString(params)}`, undefined, LOAD_FAILED)
}

/** Exactly one of `date` (the day's deck) and `seed` (a repeatable shuffle of the filtered highlights). */
export type NotebookReviewParams = { date: string } | ({ seed: number } & NotebookFilterParams)

export function fetchNotebookReview(params: NotebookReviewParams): Promise<NotebookReviewResponse> {
  const query = 'date' in params ? notebookQueryString({ date: params.date }) : notebookQueryString({ ...filterQuery(params), seed: params.seed })
  return apiJson<NotebookReviewResponse>(`${BASE}/review${query}`, undefined, LOAD_FAILED)
}

export function fetchNotebookOnThisDay(params: { date: string; tz?: string }): Promise<NotebookOnThisDayResponse> {
  return apiJson<NotebookOnThisDayResponse>(`${BASE}/on-this-day${notebookQueryString(params)}`, undefined, LOAD_FAILED)
}

export function fetchNotebookTrash(params: { cursor?: string | null; limit?: number }): Promise<NotebookTrashResponse> {
  return apiJson<NotebookTrashResponse>(`${TRASH}${notebookQueryString(params)}`, undefined, LOAD_FAILED)
}
