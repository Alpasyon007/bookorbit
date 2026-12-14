import { beforeAll, describe, expect, it } from 'vitest'
import { i18n } from '@/i18n'
import { yearReviewCardIds } from '../lib/year-review-cards'
import { formatSpan, personalityKey, yearReviewCardContent } from '../lib/year-review-content'
import { installYearReviewMessages, makeEmptyReview, makeReview } from './fixtures'

const t = (key: string, values?: Record<string, unknown>) => i18n.global.t(key, values ?? {})

describe('year review cards', () => {
  beforeAll(installYearReviewMessages)

  it('tells a full year in story order', () => {
    expect(yearReviewCardIds(makeReview())).toEqual([
      'intro',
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
    ])
  })

  it('gives a year with no reading a single card', () => {
    expect(yearReviewCardIds(makeEmptyReview())).toEqual(['empty'])
  })

  it('skips cards the year has nothing for', () => {
    const ids = yearReviewCardIds(makeReview({ goal: null, highlight: null, personality: null, topAuthors: [] }))
    expect(ids).not.toContain('goal')
    expect(ids).not.toContain('highlight')
    expect(ids).not.toContain('personality')
    expect(ids).not.toContain('authors')
  })

  it('compares books finished with the year before', () => {
    const content = yearReviewCardContent('books', makeReview(), t)
    expect(content.value).toBe('12')
    expect(content.title).toBe('books finished')
    expect(content.caption).toBe('3 more than in 2025.')
    expect(content.visual).toMatchObject({ kind: 'covers' })
  })

  it('says how far the goal still is while the year runs', () => {
    const content = yearReviewCardContent('goal', makeReview(), t)
    expect(content.value).toBe('12 of 20')
    expect(content.caption).toBe('8 books to go.')
    expect(content.visual).toEqual({ kind: 'progress', fraction: 0.6 })
  })

  it('names the reading personality and the trait behind it', () => {
    const content = yearReviewCardContent('personality', makeReview(), t)
    expect(content.value).toBe('Night Owl')
    expect(content.caption).toContain('62%')
  })

  it('falls back to a generic reader for a personality code it does not know', () => {
    expect(personalityKey('speed-reader')).toBe('generic')
  })

  it('formats spans as minutes, hours with minutes, then hours', () => {
    expect(formatSpan(30 * 60, t)).toBe('30 minutes')
    expect(formatSpan(90 * 60, t)).toBe('1h 30m')
    expect(formatSpan(100 * 3600, t)).toBe('100 hours')
  })

  it('ranks top books with untitled books named', () => {
    const content = yearReviewCardContent('topBooks', makeReview(), t)
    expect(content.visual?.kind).toBe('ranking')
    if (content.visual?.kind !== 'ranking') return
    expect(content.visual.items.map((item) => item.label)).toEqual(['Dune', 'Untitled book'])
    expect(content.visual.items[1]!.share).toBe(0.5)
  })
})
