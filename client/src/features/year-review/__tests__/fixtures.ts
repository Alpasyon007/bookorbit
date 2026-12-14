import type { YearReviewResponse } from '@bookorbit/types'
import { i18n } from '@/i18n'
import { compileIcuCatalog } from '@/i18n/icu'
import { bookorbitpp } from '@/locales/en.json'
const messages = { bookorbitpp }

export function installYearReviewMessages(): void {
  i18n.global.mergeLocaleMessage('en', compileIcuCatalog(messages, 'en'))
}

export function makeReview(overrides: Partial<YearReviewResponse> = {}): YearReviewResponse {
  const book = { bookId: 7, title: 'Dune', authors: ['Frank Herbert'], hasCover: true, coverVersion: '2026-01-01T00:00:00.000Z' }
  return {
    year: 2026,
    timezone: 'UTC',
    generatedAt: '2026-12-14T10:00:00.000Z',
    throughDay: '2026-12-14',
    partial: true,
    totals: {
      booksFinished: 12,
      reads: 13,
      rereads: 1,
      pages: 4200,
      totalSeconds: 360_000,
      readingSeconds: 300_000,
      listeningSeconds: 60_000,
      activeDays: 120,
      sessions: 300,
      booksOpened: 20,
      highlights: 40,
      notes: 5,
    },
    previousYear: { year: 2025, booksFinished: 9, totalSeconds: 200_000 },
    goal: { target: 20, reached: 12, metOn: null },
    dailyMinutes: [],
    months: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      seconds: (index + 1) * 1000,
      readingSeconds: (index + 1) * 800,
      listeningSeconds: (index + 1) * 200,
      booksFinished: index === 11 ? 3 : 1,
    })),
    hours: Array.from({ length: 24 }, (_, hour) => (hour === 21 ? 9000 : 100)),
    weekdays: [100, 200, 300, 400, 500, 600, 700],
    busiestMonth: 12,
    busiestHour: 21,
    busiestWeekday: 6,
    busiestDay: { day: '2026-07-04', seconds: 18_000 },
    longestStreak: { days: 14, startDay: '2026-03-01', endDay: '2026-03-14' },
    longestSession: { seconds: 10_800, day: '2026-07-04', book },
    finishedBooks: [{ ...book, endedOn: '2026-02-01', pageCount: 600, rating: 5 }],
    topBooks: [
      { ...book, seconds: 40_000 },
      { ...book, bookId: 8, title: null, seconds: 20_000 },
    ],
    topGenres: [{ name: 'Science Fiction', seconds: 100_000, books: 6 }],
    topAuthors: [{ authorId: 3, name: 'Ursula K. Le Guin', hasPhoto: false, seconds: 50_000, books: 3 }],
    highlight: {
      annotationId: 1,
      text: 'Fear is the mind-killer.',
      note: null,
      chapterTitle: null,
      color: 'yellow',
      createdAt: '2026-02-01T00:00:00.000Z',
      starred: true,
      book,
    },
    mostHighlightedBook: { book, highlights: 12 },
    personality: {
      code: 'night-owl',
      traits: {
        nightShare: 0.62,
        morningShare: 0.05,
        listeningShare: 0.17,
        weekendShare: 0.3,
        activeDayShare: 0.35,
        topAuthorShare: 0.14,
        medianSessionMinutes: 42,
        genreCount: 5,
        topGenreShare: 0.3,
        booksPerMonth: 1.1,
      },
    },
    ...overrides,
  }
}

export function makeEmptyReview(): YearReviewResponse {
  return makeReview({
    totals: {
      booksFinished: 0,
      reads: 0,
      rereads: 0,
      pages: 0,
      totalSeconds: 0,
      readingSeconds: 0,
      listeningSeconds: 0,
      activeDays: 0,
      sessions: 0,
      booksOpened: 0,
      highlights: 0,
      notes: 0,
    },
    previousYear: null,
    goal: null,
    busiestMonth: null,
    busiestHour: null,
    busiestWeekday: null,
    busiestDay: null,
    longestStreak: null,
    longestSession: null,
    finishedBooks: [],
    topBooks: [],
    topGenres: [],
    topAuthors: [],
    highlight: null,
    mostHighlightedBook: null,
    personality: null,
  })
}
