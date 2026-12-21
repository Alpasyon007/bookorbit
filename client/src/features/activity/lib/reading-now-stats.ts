import type { ReadingCalendarDay } from '@bookorbit/types'
import { addDays, weekdayOf } from '@/features/statistics/shared/lib/format'

export interface ReadingNowStats {
  todaySeconds: number
  todaySessions: number
  weekSeconds: number
  /** This week against the same days of last week, as a share: -0.79 is 79% less. Null with nothing to compare. */
  weekChange: number | null
}

/** The first weekday where the reader's language is spoken; Monday where the platform cannot say. */
export function localeWeekStart(locale: string): number {
  try {
    const intl = new Intl.Locale(locale).maximize() as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } }
    return ((intl.getWeekInfo?.() ?? intl.weekInfo)?.firstDay ?? 1) % 7
  } catch {
    return 1
  }
}

/** `days` must reach back two weeks from `today`. `weekStart` is 0 for Sunday, 1 for Monday. */
export function readingNowStats(days: readonly ReadingCalendarDay[], today: string, weekStart: number): ReadingNowStats {
  const byDay = new Map(days.map((day) => [day.day, day]))
  const secondsOn = (day: string) => {
    const held = byDay.get(day)
    return held ? held.readingSeconds + held.listeningSeconds : 0
  }
  const sinceStart = (weekdayOf(today) - weekStart + 7) % 7
  let weekSeconds = 0
  let lastWeekSeconds = 0
  for (let back = 0; back <= sinceStart; back++) {
    weekSeconds += secondsOn(addDays(today, -back))
    lastWeekSeconds += secondsOn(addDays(today, -back - 7))
  }
  return {
    todaySeconds: secondsOn(today),
    todaySessions: byDay.get(today)?.sessionsCount ?? 0,
    weekSeconds,
    weekChange: lastWeekSeconds > 0 ? weekSeconds / lastWeekSeconds - 1 : null,
  }
}
