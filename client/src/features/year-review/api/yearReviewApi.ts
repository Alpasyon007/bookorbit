import type { ReadingHistorySummary, YearReviewResponse } from '@bookorbit/types'
import { api } from '@/lib/api'

export class YearReviewRequestError extends Error {
  constructor(readonly status: number) {
    super(`Year in review request failed: ${status}`)
    this.name = 'YearReviewRequestError'
  }
}

export async function fetchYearReview(year: number, signal?: AbortSignal): Promise<YearReviewResponse> {
  const res = await api(`/api/v1/bookorbitpp/year-review/${year}`, { signal })
  if (!res.ok) throw new YearReviewRequestError(res.status)
  return res.json() as Promise<YearReviewResponse>
}

/** Years with a completed read, which is what the year picker offers besides the current year. */
export async function fetchYearsWithReads(year: number, signal?: AbortSignal): Promise<number[]> {
  const res = await api(`/api/v1/reading-history/summary?year=${year}`, { signal })
  if (!res.ok) throw new YearReviewRequestError(res.status)
  const summary = (await res.json()) as Pick<ReadingHistorySummary, 'years'>
  return (summary.years ?? []).map((entry) => entry.year)
}
