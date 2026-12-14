import { describe, expect, it } from 'vitest'
import type { ActivityDayPoint } from '@bookorbit/types'
import { heatmapValues, isDayInYear, summarizeActivityYear } from './activity-calendar'

function day(date: string, totalSeconds: number, sessionsCount = totalSeconds > 0 ? 1 : 0): ActivityDayPoint {
  return {
    day: date,
    totalSeconds,
    readingSeconds: totalSeconds,
    listeningSeconds: 0,
    sessionsCount,
    bySource: { bookorbit: totalSeconds, ios: 0, watchos: 0, android: 0, koreader: 0, kobo: 0 },
  }
}

describe('summarizeActivityYear', () => {
  it('totals the year and finds the longest run of reading days', () => {
    const summary = summarizeActivityYear([
      day('2026-01-01', 600),
      day('2026-01-02', 1200),
      day('2026-01-03', 0),
      day('2026-01-04', 300),
      day('2026-01-05', 300),
      day('2026-01-06', 300, 2),
    ])
    expect(summary).toMatchObject({ totalSeconds: 2700, activeDays: 5, sessions: 6, longestStreak: 3 })
  })

  it('lists the busiest days first, earlier day winning a tie', () => {
    const summary = summarizeActivityYear([day('2026-02-01', 100), day('2026-02-02', 900), day('2026-02-03', 900), day('2026-02-04', 0)], 2)
    expect(summary.busiestDays.map((entry) => entry.day)).toEqual(['2026-02-02', '2026-02-03'])
  })
})

describe('heatmapValues', () => {
  it('reports minutes to one decimal', () => {
    expect(heatmapValues([day('2026-03-01', 95)])).toEqual([['2026-03-01', 1.6]])
  })
})

describe('isDayInYear', () => {
  it('accepts only days of the given year', () => {
    expect(isDayInYear('2026-03-01', 2026)).toBe(true)
    expect(isDayInYear('2025-03-01', 2026)).toBe(false)
    expect(isDayInYear('2026-3-1', 2026)).toBe(false)
  })
})
