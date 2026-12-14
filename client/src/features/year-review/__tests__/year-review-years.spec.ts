import { describe, expect, it } from 'vitest'
import { defaultReviewYear, parseYearParam, reviewYearOptions } from '../lib/year-review-years'

describe('year review years', () => {
  it('opens on the year just ended during January', () => {
    expect(defaultReviewYear('2027-01-09')).toBe(2026)
    expect(defaultReviewYear('2026-12-14')).toBe(2026)
  })

  it('accepts only four digit years the server can answer', () => {
    expect(parseYearParam('2024', 2026)).toBe(2024)
    expect(parseYearParam('2027', 2026)).toBeNull()
    expect(parseYearParam('1999', 2026)).toBeNull()
    expect(parseYearParam('abc', 2026)).toBeNull()
    expect(parseYearParam(undefined, 2026)).toBeNull()
  })

  it('lists the current year, known years and the selected one, newest first', () => {
    expect(reviewYearOptions(2026, [2021, 2024, 2024, 2030], 2019)).toEqual([2026, 2024, 2021, 2019])
  })
})
