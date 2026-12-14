import type { YearReviewResponse } from '@bookorbit/types'

export const YEAR_REVIEW_CARD_IDS = [
  'intro',
  'empty',
  'time',
  'books',
  'goal',
  'months',
  'rhythm',
  'streak',
  'topBooks',
  'genres',
  'authors',
  'highlight',
  'personality',
  'summary',
] as const

export type YearReviewCardId = (typeof YEAR_REVIEW_CARD_IDS)[number]

export function hasReading(review: YearReviewResponse): boolean {
  const { totals } = review
  return totals.totalSeconds > 0 || totals.booksFinished > 0 || totals.reads > 0
}

/** The cards a year has something to say on, in story order. A year with nothing read gets one card. */
export function yearReviewCardIds(review: YearReviewResponse): YearReviewCardId[] {
  if (!hasReading(review)) return ['empty']

  const { totals } = review
  const included: Record<YearReviewCardId, boolean> = {
    intro: true,
    empty: false,
    time: totals.totalSeconds > 0,
    books: totals.booksFinished > 0,
    goal: review.goal != null && review.goal.target > 0,
    months: review.busiestMonth != null && review.months.some((month) => month.seconds > 0),
    rhythm: review.busiestHour != null && review.hours.some((seconds) => seconds > 0),
    streak: (review.longestStreak?.days ?? 0) >= 2 || (review.longestSession?.seconds ?? 0) > 0,
    topBooks: review.topBooks.length > 0,
    genres: review.topGenres.length > 0,
    authors: review.topAuthors.length > 0,
    highlight: review.highlight != null,
    personality: review.personality != null,
    summary: true,
  }
  return YEAR_REVIEW_CARD_IDS.filter((id) => included[id])
}
