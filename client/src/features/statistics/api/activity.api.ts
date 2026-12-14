import type {
  ActivityCalendarResponse,
  ActivityCompletionSpeedResponse,
  ActivityDayDetailResponse,
  ActivityGenreTimeResponse,
  ActivityMediaBucket,
  ActivityPaceDetailResponse,
  ActivitySessionPatternsResponse,
} from '@bookorbit/types'
import { api } from '@/lib/api'

export class ActivityRequestError extends Error {
  constructor(readonly status: number) {
    super(`Activity request failed: ${status}`)
    this.name = 'ActivityRequestError'
  }
}

export interface ActivityQuery {
  libraryIds: readonly number[]
  format?: string | null
  media?: ActivityMediaBucket | null
}

function search({ libraryIds, format, media }: ActivityQuery): string {
  const params = new URLSearchParams()
  libraryIds.forEach((id) => params.append('libraryIds', String(id)))
  if (format) params.set('format', format)
  if (media) params.set('media', media)
  const value = params.toString()
  return value ? `?${value}` : ''
}

async function read<T>(path: string, query: ActivityQuery, signal?: AbortSignal): Promise<T> {
  const res = await api(`/api/v1/user-statistics/${path}${search(query)}`, { signal })
  if (!res.ok) throw new ActivityRequestError(res.status)
  return res.json() as Promise<T>
}

export function fetchActivityCalendar(year: number, query: ActivityQuery, signal?: AbortSignal): Promise<ActivityCalendarResponse> {
  return read(`activity-calendar/${year}`, query, signal)
}

export function fetchActivityDay(day: string, query: ActivityQuery, signal?: AbortSignal): Promise<ActivityDayDetailResponse> {
  return read(`activity-days/${encodeURIComponent(day)}`, query, signal)
}

export function fetchActivitySessionPatterns(query: ActivityQuery, signal?: AbortSignal): Promise<ActivitySessionPatternsResponse> {
  return read('activity-details/session-patterns', { libraryIds: query.libraryIds }, signal)
}

export function fetchActivityCompletionSpeed(query: ActivityQuery, signal?: AbortSignal): Promise<ActivityCompletionSpeedResponse> {
  return read('activity-details/completion-speed', { libraryIds: query.libraryIds, format: query.format }, signal)
}

export function fetchActivityGenreTime(query: ActivityQuery, signal?: AbortSignal): Promise<ActivityGenreTimeResponse> {
  return read('activity-details/genre-time', { libraryIds: query.libraryIds }, signal)
}

export function fetchActivityPace(query: ActivityQuery, signal?: AbortSignal): Promise<ActivityPaceDetailResponse> {
  return read('activity-details/pace', query, signal)
}
