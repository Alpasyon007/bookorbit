import type { ActivityDayPoint } from '@bookorbit/types'

export interface ActivityYearSummary {
  totalSeconds: number
  readingSeconds: number
  listeningSeconds: number
  sessions: number
  activeDays: number
  longestStreak: number
  busiestDays: ActivityDayPoint[]
}

/** Totals for a calendar year, plus the busiest days, which double as keyboard shortcuts into the chart. */
export function summarizeActivityYear(days: readonly ActivityDayPoint[], busiestLimit = 5): ActivityYearSummary {
  let totalSeconds = 0
  let readingSeconds = 0
  let listeningSeconds = 0
  let sessions = 0
  let activeDays = 0
  let streak = 0
  let longestStreak = 0
  for (const day of days) {
    totalSeconds += day.totalSeconds
    readingSeconds += day.readingSeconds
    listeningSeconds += day.listeningSeconds
    sessions += day.sessionsCount
    if (day.totalSeconds > 0) {
      activeDays += 1
      streak += 1
      longestStreak = Math.max(longestStreak, streak)
    } else {
      streak = 0
    }
  }
  const busiestDays = days
    .filter((day) => day.totalSeconds > 0)
    .sort((a, b) => b.totalSeconds - a.totalSeconds || a.day.localeCompare(b.day))
    .slice(0, busiestLimit)
  return { totalSeconds, readingSeconds, listeningSeconds, sessions, activeDays, longestStreak, busiestDays }
}

/** Minutes per day bins for the heatmap, fixed so colours mean the same thing every year. */
export const ACTIVITY_HEATMAP_BINS = [15, 30, 60] as const

export function heatmapValues(days: readonly ActivityDayPoint[]): Array<[string, number]> {
  return days.map((day) => [day.day, Math.round(day.totalSeconds / 6) / 10])
}

export function isDayInYear(day: string, year: number): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day.startsWith(`${year}-`)
}
