import { YEAR_REVIEW_MIN_YEAR } from '@bookorbit/types'

/** In January the year just ended is the one worth telling; the new one has barely started. */
export function defaultReviewYear(today: string): number {
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  return month === 1 && year - 1 >= YEAR_REVIEW_MIN_YEAR ? year - 1 : year
}

export function parseYearParam(value: unknown, currentYear: number): number | null {
  const raw = Array.isArray(value) ? value[0] : value
  if (typeof raw !== 'string' || !/^\d{4}$/.test(raw)) return null
  const year = Number(raw)
  return year >= YEAR_REVIEW_MIN_YEAR && year <= currentYear ? year : null
}

export function reviewYearOptions(currentYear: number, knownYears: readonly number[], selected?: number | null): number[] {
  const years = new Set<number>([currentYear, ...knownYears])
  if (selected != null) years.add(selected)
  return [...years].filter((year) => Number.isInteger(year) && year >= YEAR_REVIEW_MIN_YEAR && year <= currentYear).sort((a, b) => b - a)
}
