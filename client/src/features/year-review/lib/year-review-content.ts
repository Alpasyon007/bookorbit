import type { YearReviewBook, YearReviewPersonalityCode, YearReviewResponse } from '@bookorbit/types'
import { formatDate, formatNumber, formatPercent } from '@/i18n/formatters'
import { formatDayLong, formatMonthName } from '@/features/reading-history/lib/history-format'
import type { YearReviewCardId } from './year-review-cards'

type Translate = (key: string, values?: Record<string, unknown>) => string

const K = 'bookorbitpp.yearReview.'
const MAX_COVERS = 12
const MAX_QUOTE_CHARS = 320

export interface YearReviewStat {
  label: string
  value: string
}

export interface YearReviewRankItem {
  key: string
  label: string
  detail: string
  /** 0..1 of the leader, for the bar behind the row. */
  share: number
  book?: YearReviewBook
  author?: { id: number; hasPhoto: boolean }
}

export type YearReviewVisual =
  | { kind: 'covers'; books: YearReviewBook[] }
  | { kind: 'progress'; fraction: number }
  | { kind: 'bars'; values: number[]; labels: string[]; highlight: number | null; unit: 'month' | 'hour' }
  | { kind: 'ranking'; items: YearReviewRankItem[]; media: 'book' | 'author' | 'none' }
  | { kind: 'quote'; text: string; source: string; note: string | null; book: YearReviewBook }

export interface YearReviewCardContent {
  id: YearReviewCardId
  eyebrow: string
  value: string | null
  title: string
  caption: string | null
  stats: YearReviewStat[]
  visual: YearReviewVisual | null
  /** Hue offset from the primary token, so each card has its own colour within the theme. */
  hue: number
}

const PERSONALITY_KEYS: Record<YearReviewPersonalityCode, string> = {
  'night-owl': 'nightOwl',
  'early-bird': 'earlyBird',
  marathoner: 'marathoner',
  listener: 'listener',
  explorer: 'explorer',
  devotee: 'devotee',
  'daily-ritual': 'dailyRitual',
  'page-turner': 'pageTurner',
  weekender: 'weekender',
  'free-spirit': 'freeSpirit',
}

const CARD_HUES: Record<YearReviewCardId, number> = {
  intro: 0,
  empty: 0,
  time: 40,
  books: 80,
  goal: 120,
  months: 160,
  rhythm: 200,
  streak: 240,
  topBooks: 280,
  genres: 320,
  authors: 20,
  highlight: 60,
  personality: 100,
  summary: 0,
}

/** A length of time at the size a story card shows it: minutes, then hours and minutes, then hours. */
export function formatSpan(seconds: number, t: Translate): string {
  const minutes = Math.max(0, Math.round(seconds / 60))
  if (minutes < 60) return t(`${K}units.minutes`, { count: minutes })
  if (minutes < 600) {
    return t(`${K}units.hoursMinutes`, { hours: formatNumber(Math.floor(minutes / 60)), minutes: String(minutes % 60).padStart(2, '0') })
  }
  return t(`${K}units.hours`, { count: Math.round(minutes / 60) })
}

export function hourLabel(hour: number): string {
  return formatDate(new Date(2000, 0, 1, hour), { hour: 'numeric' })
}

/** 0 is Sunday; 2 January 2000 was one. */
export function weekdayLabel(day: number, style: 'long' | 'short' = 'long'): string {
  return formatDate(new Date(2000, 0, 2 + day), { weekday: style })
}

export function personalityKey(code: string): string {
  return PERSONALITY_KEYS[code as YearReviewPersonalityCode] ?? 'generic'
}

export function bookTitle(book: YearReviewBook, t: Translate): string {
  return book.title?.trim() || t(`${K}untitled`)
}

function base(id: YearReviewCardId): Pick<YearReviewCardContent, 'id' | 'hue' | 'stats' | 'visual' | 'caption' | 'value'> {
  return { id, hue: CARD_HUES[id], stats: [], visual: null, caption: null, value: null }
}

function stat(label: string, value: string): YearReviewStat {
  return { label, value }
}

function intro(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  const { totals } = review
  const stats: YearReviewStat[] = []
  if (totals.booksFinished > 0) stats.push(stat(t(`${K}stats.booksFinished`), formatNumber(totals.booksFinished)))
  if (totals.totalSeconds > 0) stats.push(stat(t(`${K}stats.timeRead`), formatSpan(totals.totalSeconds, t)))
  if (totals.activeDays > 0) stats.push(stat(t(`${K}stats.activeDays`), formatNumber(totals.activeDays)))
  return {
    ...base('intro'),
    eyebrow: t(`${K}cards.intro.eyebrow`),
    value: String(review.year),
    title: review.partial ? t(`${K}cards.intro.titlePartial`) : t(`${K}cards.intro.title`),
    caption: review.partial ? t(`${K}cards.intro.through`, { date: formatDayLong(review.throughDay) }) : t(`${K}cards.intro.complete`),
    stats,
  }
}

function empty(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  return {
    ...base('empty'),
    eyebrow: t(`${K}cards.intro.eyebrow`),
    value: String(review.year),
    title: t(`${K}cards.empty.title`),
    caption: t(`${K}cards.empty.body`, { year: review.year }),
  }
}

function time(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  const { totals } = review
  const both = totals.readingSeconds > 0 && totals.listeningSeconds > 0
  const titleKey = both ? 'title' : totals.listeningSeconds > 0 ? 'titleListening' : 'titleReading'
  const stats: YearReviewStat[] = []
  if (both) {
    stats.push(stat(t(`${K}stats.reading`), formatSpan(totals.readingSeconds, t)))
    stats.push(stat(t(`${K}stats.listening`), formatSpan(totals.listeningSeconds, t)))
  }
  if (totals.activeDays > 0) stats.push(stat(t(`${K}stats.activeDays`), formatNumber(totals.activeDays)))
  if (totals.sessions > 0) stats.push(stat(t(`${K}stats.sessions`), formatNumber(totals.sessions)))
  return {
    ...base('time'),
    eyebrow: t(`${K}cards.time.eyebrow`),
    value: formatSpan(totals.totalSeconds, t),
    title: t(`${K}cards.time.${titleKey}`),
    caption: totals.activeDays > 0 ? t(`${K}cards.time.perDay`, { duration: formatSpan(totals.totalSeconds / totals.activeDays, t) }) : null,
    stats,
  }
}

function books(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  const { totals, previousYear } = review
  let caption: string | null = null
  if (previousYear) {
    const diff = totals.booksFinished - previousYear.booksFinished
    if (diff > 0) caption = t(`${K}cards.books.more`, { count: diff, year: previousYear.year })
    else if (diff < 0) caption = t(`${K}cards.books.fewer`, { count: -diff, year: previousYear.year })
    else caption = t(`${K}cards.books.same`, { year: previousYear.year })
  }
  const stats: YearReviewStat[] = []
  if (totals.pages > 0) stats.push(stat(t(`${K}stats.pages`), formatNumber(totals.pages)))
  if (totals.rereads > 0) stats.push(stat(t(`${K}stats.rereads`), formatNumber(totals.rereads)))
  if (totals.booksOpened > 0) stats.push(stat(t(`${K}stats.booksOpened`), formatNumber(totals.booksOpened)))
  return {
    ...base('books'),
    eyebrow: t(`${K}cards.books.eyebrow`),
    value: formatNumber(totals.booksFinished),
    title: t(`${K}cards.books.title`, { count: totals.booksFinished }),
    caption,
    stats,
    visual: review.finishedBooks.length ? { kind: 'covers', books: review.finishedBooks.slice(-MAX_COVERS) } : null,
  }
}

function goal(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  const { target, reached, metOn } = review.goal!
  const met = reached >= target
  let caption: string
  if (metOn) caption = t(`${K}cards.goal.metOn`, { date: formatDayLong(metOn) })
  else if (met) caption = t(`${K}cards.goal.met`)
  else if (review.partial) caption = t(`${K}cards.goal.toGo`, { count: target - reached })
  else caption = t(`${K}cards.goal.short`, { count: target - reached })
  return {
    ...base('goal'),
    eyebrow: t(`${K}cards.goal.eyebrow`),
    value: t(`${K}cards.goal.value`, { reached: formatNumber(reached), target: formatNumber(target) }),
    title: met ? t(`${K}cards.goal.titleMet`) : review.partial ? t(`${K}cards.goal.titleOnTheWay`) : t(`${K}cards.goal.titleMissed`),
    caption,
    visual: { kind: 'progress', fraction: Math.min(1, target > 0 ? reached / target : 0) },
  }
}

function months(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  const busiest = review.months.find((month) => month.month === review.busiestMonth) ?? null
  return {
    ...base('months'),
    eyebrow: t(`${K}cards.months.eyebrow`),
    value: review.busiestMonth != null ? formatMonthName(review.busiestMonth, 'long') : null,
    title: t(`${K}cards.months.title`),
    caption: busiest ? t(`${K}cards.months.caption`, { duration: formatSpan(busiest.seconds, t), count: busiest.booksFinished }) : null,
    visual: {
      kind: 'bars',
      unit: 'month',
      values: review.months.map((month) => Math.round(month.seconds / 60)),
      labels: review.months.map((month) => formatMonthName(month.month, 'narrow')),
      highlight: review.busiestMonth != null ? review.busiestMonth - 1 : null,
    },
  }
}

function rhythm(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  return {
    ...base('rhythm'),
    eyebrow: t(`${K}cards.rhythm.eyebrow`),
    value: review.busiestHour != null ? hourLabel(review.busiestHour) : null,
    title: t(`${K}cards.rhythm.title`),
    caption: review.busiestWeekday != null ? t(`${K}cards.rhythm.weekday`, { day: weekdayLabel(review.busiestWeekday) }) : null,
    visual: {
      kind: 'bars',
      unit: 'hour',
      values: review.hours.map((seconds) => Math.round(seconds / 60)),
      labels: review.hours.map((_, hour) => hourLabel(hour)),
      highlight: review.busiestHour,
    },
  }
}

function streak(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  const { longestStreak, longestSession, busiestDay } = review
  const hasStreak = (longestStreak?.days ?? 0) >= 2
  const stats: YearReviewStat[] = []
  if (hasStreak && longestSession) {
    stats.push(
      stat(
        t(`${K}stats.longestSession`),
        t(`${K}cards.streak.onDay`, { duration: formatSpan(longestSession.seconds, t), date: formatDayLong(longestSession.day) }),
      ),
    )
  }
  if (busiestDay) {
    stats.push(
      stat(
        t(`${K}stats.busiestDay`),
        t(`${K}cards.streak.onDay`, { duration: formatSpan(busiestDay.seconds, t), date: formatDayLong(busiestDay.day) }),
      ),
    )
  }
  if (hasStreak) {
    return {
      ...base('streak'),
      eyebrow: t(`${K}cards.streak.eyebrow`),
      value: t(`${K}units.days`, { count: longestStreak!.days }),
      title: t(`${K}cards.streak.title`),
      caption: t(`${K}cards.streak.range`, { start: formatDayLong(longestStreak!.startDay), end: formatDayLong(longestStreak!.endDay) }),
      stats,
    }
  }
  return {
    ...base('streak'),
    eyebrow: t(`${K}cards.streak.eyebrow`),
    value: formatSpan(longestSession!.seconds, t),
    title: t(`${K}cards.streak.sessionTitle`),
    caption: longestSession!.book
      ? t(`${K}cards.streak.sessionWith`, { title: bookTitle(longestSession!.book, t), date: formatDayLong(longestSession!.day) })
      : formatDayLong(longestSession!.day),
    stats,
  }
}

function topBooks(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  const [first] = review.topBooks
  const max = first!.seconds || 1
  return {
    ...base('topBooks'),
    eyebrow: t(`${K}cards.topBooks.eyebrow`),
    value: bookTitle(first!, t),
    title: t(`${K}cards.topBooks.title`),
    caption: first!.authors.length ? first!.authors.join(', ') : null,
    visual: {
      kind: 'ranking',
      media: 'book',
      items: review.topBooks.map((book, index) => ({
        key: `${book.bookId ?? 'deleted'}-${index}`,
        label: bookTitle(book, t),
        detail: formatSpan(book.seconds, t),
        share: book.seconds / max,
        book,
      })),
    },
  }
}

function genres(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  const [first] = review.topGenres
  const max = first!.seconds || 1
  return {
    ...base('genres'),
    eyebrow: t(`${K}cards.genres.eyebrow`),
    value: first!.name,
    title: t(`${K}cards.genres.title`),
    caption: t(`${K}cards.ranking.caption`, { duration: formatSpan(first!.seconds, t), count: first!.books }),
    visual: {
      kind: 'ranking',
      media: 'none',
      items: review.topGenres.map((genre) => ({
        key: genre.name,
        label: genre.name,
        detail: formatSpan(genre.seconds, t),
        share: genre.seconds / max,
      })),
    },
  }
}

function authors(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  const [first] = review.topAuthors
  const max = first!.seconds || 1
  return {
    ...base('authors'),
    eyebrow: t(`${K}cards.authors.eyebrow`),
    value: first!.name,
    title: t(`${K}cards.authors.title`),
    caption: t(`${K}cards.ranking.caption`, { duration: formatSpan(first!.seconds, t), count: first!.books }),
    visual: {
      kind: 'ranking',
      media: 'author',
      items: review.topAuthors.map((author) => ({
        key: String(author.authorId),
        label: author.name,
        detail: formatSpan(author.seconds, t),
        share: author.seconds / max,
        author: { id: author.authorId, hasPhoto: author.hasPhoto },
      })),
    },
  }
}

function truncate(text: string, max: number): string {
  const trimmed = text.trim().replace(/\s+/g, ' ')
  return trimmed.length > max ? `${trimmed.slice(0, max - 1).trimEnd()}…` : trimmed
}

function highlight(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  const item = review.highlight!
  const title = bookTitle(item.book, t)
  return {
    ...base('highlight'),
    eyebrow: t(`${K}cards.highlight.eyebrow`),
    title: t(`${K}cards.highlight.title`),
    caption: t(`${K}cards.highlight.counts`, { highlights: review.totals.highlights, notes: review.totals.notes }),
    stats: review.mostHighlightedBook
      ? [
          stat(
            t(`${K}stats.mostHighlighted`),
            t(`${K}cards.highlight.mostHighlighted`, {
              title: bookTitle(review.mostHighlightedBook.book, t),
              count: review.mostHighlightedBook.highlights,
            }),
          ),
        ]
      : [],
    visual: {
      kind: 'quote',
      text: truncate(item.text, MAX_QUOTE_CHARS),
      source: item.book.authors.length ? t(`${K}cards.highlight.source`, { title, author: item.book.authors[0] }) : title,
      note: item.note ? truncate(item.note, 140) : null,
      book: item.book,
    },
  }
}

function traitCaption(review: YearReviewResponse, t: Translate): string | null {
  const personality = review.personality!
  const traits = personality.traits
  const P = `${K}cards.personality.traits.`
  switch (personality.code) {
    case 'night-owl':
      return t(`${P}night`, { percent: formatPercent(traits.nightShare) })
    case 'early-bird':
      return t(`${P}morning`, { percent: formatPercent(traits.morningShare) })
    case 'marathoner':
      return t(`${P}session`, { duration: formatSpan(traits.medianSessionMinutes * 60, t) })
    case 'listener':
      return t(`${P}listening`, { percent: formatPercent(traits.listeningShare) })
    case 'explorer':
      return t(`${P}genres`, { count: traits.genreCount })
    case 'devotee':
      return t(`${P}author`, { percent: formatPercent(traits.topAuthorShare) })
    case 'daily-ritual':
      return t(`${P}days`, { percent: formatPercent(traits.activeDayShare) })
    case 'page-turner':
      return t(`${P}pace`, { value: formatNumber(traits.booksPerMonth, { maximumFractionDigits: 1 }) })
    case 'weekender':
      return t(`${P}weekend`, { percent: formatPercent(traits.weekendShare) })
    default:
      return null
  }
}

function personality(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  const key = personalityKey(review.personality!.code)
  const traits = review.personality!.traits
  const stats: YearReviewStat[] = [stat(t(`${K}stats.activeDayShare`), formatPercent(traits.activeDayShare))]
  if (traits.medianSessionMinutes > 0) stats.push(stat(t(`${K}stats.typicalSession`), formatSpan(traits.medianSessionMinutes * 60, t)))
  if (traits.genreCount > 0) stats.push(stat(t(`${K}stats.genres`), formatNumber(traits.genreCount)))
  return {
    ...base('personality'),
    eyebrow: t(`${K}cards.personality.eyebrow`),
    value: t(`${K}personalities.${key}.name`),
    title: t(`${K}personalities.${key}.description`),
    caption: traitCaption(review, t),
    stats,
  }
}

function summary(review: YearReviewResponse, t: Translate): YearReviewCardContent {
  const { totals } = review
  const stats: YearReviewStat[] = []
  if (totals.booksFinished > 0) stats.push(stat(t(`${K}stats.booksFinished`), formatNumber(totals.booksFinished)))
  if (totals.totalSeconds > 0) stats.push(stat(t(`${K}stats.timeRead`), formatSpan(totals.totalSeconds, t)))
  if (totals.pages > 0) stats.push(stat(t(`${K}stats.pages`), formatNumber(totals.pages)))
  if (totals.activeDays > 0) stats.push(stat(t(`${K}stats.activeDays`), formatNumber(totals.activeDays)))
  if ((review.longestStreak?.days ?? 0) >= 2)
    stats.push(stat(t(`${K}stats.longestStreak`), t(`${K}units.days`, { count: review.longestStreak!.days })))
  if (review.topGenres[0]) stats.push(stat(t(`${K}stats.topGenre`), review.topGenres[0].name))
  if (review.topAuthors[0]) stats.push(stat(t(`${K}stats.topAuthor`), review.topAuthors[0].name))
  if (review.personality) stats.push(stat(t(`${K}stats.personality`), t(`${K}personalities.${personalityKey(review.personality.code)}.name`)))
  return {
    ...base('summary'),
    eyebrow: t(`${K}cards.summary.eyebrow`, { year: review.year }),
    title: t(`${K}cards.summary.title`),
    caption: review.partial ? t(`${K}cards.summary.partial`) : null,
    stats: stats.slice(0, 8),
  }
}

const BUILDERS: Record<YearReviewCardId, (review: YearReviewResponse, t: Translate) => YearReviewCardContent> = {
  intro,
  empty,
  time,
  books,
  goal,
  months,
  rhythm,
  streak,
  topBooks,
  genres,
  authors,
  highlight,
  personality,
  summary,
}

/** What a card says, shared by the card on screen and the image a reader shares from it. */
export function yearReviewCardContent(id: YearReviewCardId, review: YearReviewResponse, t: Translate): YearReviewCardContent {
  return BUILDERS[id](review, t)
}
