import type { FinishedBook, ReadingCalendarDay } from '@bookorbit/types'
import { addDays, diffDays } from '@/features/statistics/shared/lib/format'

/** The dial is drawn in a square of this side, centred. */
export const DIAL_SIZE = 360
const CENTRE = DIAL_SIZE / 2
const BAR_INNER = 120
const BAR_LONGEST = 34
const BAR_SHORTEST = 4
const LETTER_RADIUS = 169
const DOT_RADIUS = 108
const DOT_STEP = 7
/** Dots on one day stack towards the middle this many deep; more would run into the number. */
const DOT_DEPTH = 3

export interface DialPoint {
  x: number
  y: number
}

export interface DialBar {
  day: string
  from: DialPoint
  to: DialPoint
  seconds: number
}

export interface YearDial {
  bars: DialBar[]
  /** Finished books, one dot each up to three a day. */
  dots: (DialPoint & { key: string })[]
  letters: (DialPoint & { month: number })[]
  /** Where today is, or null when the period is over. */
  today: { from: DialPoint; to: DialPoint } | null
  /** 1 on the period's first day; its length once it is over. */
  dayNumber: number
}

function pointAt(share: number, radius: number): DialPoint {
  const angle = share * 2 * Math.PI - Math.PI / 2
  const round = (value: number) => Math.round(value * 100) / 100
  return { x: round(CENTRE + Math.cos(angle) * radius), y: round(CENTRE + Math.sin(angle) * radius) }
}

/** A calendar year as a clock face: January at the top, each day's time a bar pointing out. */
export function buildYearDial(year: number, today: string, days: readonly ReadingCalendarDay[], finished: readonly FinishedBook[]): YearDial {
  const first = `${year}-01-01`
  const length = diffDays(first, `${year + 1}-01-01`)
  const shareOf = (day: string) => (diffDays(first, day) + 0.5) / length
  const inYear = (day: string) => day.startsWith(`${year}-`)

  const read = days.filter((day) => inYear(day.day)).map((day) => ({ day: day.day, seconds: day.readingSeconds + day.listeningSeconds }))
  const longest = Math.max(1, ...read.map((day) => day.seconds))
  const bars = read
    .filter((day) => day.seconds > 0)
    .map(({ day, seconds }) => {
      const share = shareOf(day)
      // The root keeps an ordinary evening visible beside one very long day.
      const reach = BAR_SHORTEST + (BAR_LONGEST - BAR_SHORTEST) * Math.sqrt(seconds / longest)
      return { day, seconds, from: pointAt(share, BAR_INNER), to: pointAt(share, BAR_INNER + reach) }
    })

  const perDay = new Map<string, number>()
  const dots: YearDial['dots'] = []
  finished.forEach((book, index) => {
    if (!inYear(book.endedOn)) return
    const depth = perDay.get(book.endedOn) ?? 0
    perDay.set(book.endedOn, depth + 1)
    if (depth < DOT_DEPTH) dots.push({ key: `${book.endedOn}:${index}`, ...pointAt(shareOf(book.endedOn), DOT_RADIUS - depth * DOT_STEP) })
  })

  const letters = Array.from({ length: 12 }, (_, month) => {
    const start = `${year}-${String(month + 1).padStart(2, '0')}-01`
    return { month, ...pointAt((diffDays(first, start) + 15) / length, LETTER_RADIUS) }
  })

  const elapsed = diffDays(first, today)
  const running = elapsed >= 0 && elapsed < length
  return {
    bars,
    dots,
    letters,
    today: running ? { from: pointAt(shareOf(today), BAR_INNER - 5), to: pointAt(shareOf(today), BAR_INNER + BAR_LONGEST + 4) } : null,
    dayNumber: running ? elapsed + 1 : elapsed < 0 ? 0 : length,
  }
}

/** The day under a point of the dial, for a tap; null in the middle, outside the ring or after `today`. */
export function dialDayAt(year: number, today: string, point: DialPoint): string | null {
  const x = point.x - CENTRE
  const y = point.y - CENTRE
  const distance = Math.hypot(x, y)
  if (distance < BAR_INNER - 22 || distance > CENTRE) return null
  const first = `${year}-01-01`
  const length = diffDays(first, `${year + 1}-01-01`)
  const share = ((Math.atan2(y, x) + Math.PI / 2) / (2 * Math.PI) + 1) % 1
  const day = addDays(first, Math.min(length - 1, Math.floor(share * length)))
  return day <= today ? day : null
}
