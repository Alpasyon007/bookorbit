import { describe, expect, it } from 'vitest'
import type { AchievementCategoryGroup, AchievementItem, FinishedBook, ReadingCalendarDay } from '@bookorbit/types'
import type { ClosestUnlock } from '@/features/achievements/lib/achievement-showcase'
import type { TieredGroup } from '@/features/achievements/types'
import { achievementOrbit, earnedInYear, expectedUnlock, ORBIT_SIZE } from './achievement-orbit'
import { localeWeekStart, readingNowStats } from './reading-now-stats'
import { buildYearDial, DIAL_SIZE, dialDayAt } from './year-dial'
import { pagesFinished, shelfSpines } from './year-shelf'

const TODAY = '2026-12-14'

function day(key: string, minutes: number, sessions = 1): ReadingCalendarDay {
  return { day: key, readingSeconds: minutes * 60, listeningSeconds: 0, sessionsCount: sessions }
}

function book(endedOn: string, pageCount: number | null = 300, title = 'A book'): FinishedBook {
  return { bookId: 1, title, hasCover: false, coverVersion: null, pageCount, startedOn: null, endedOn, listened: false }
}

describe('buildYearDial', () => {
  it('puts January first at the top and points longer days further out', () => {
    const dial = buildYearDial(2026, TODAY, [day('2026-01-01', 10), day('2026-07-02', 90), day('2025-12-31', 500)], [])
    expect(dial.bars.map((bar) => bar.day)).toEqual(['2026-01-01', '2026-07-02'])
    const reach = (bar: (typeof dial.bars)[number]) => Math.hypot(bar.to.x - bar.from.x, bar.to.y - bar.from.y)
    expect(dial.bars[0]!.to.y).toBeLessThan(DIAL_SIZE / 2)
    expect(dial.bars[1]!.to.y).toBeGreaterThan(DIAL_SIZE / 2)
    expect(reach(dial.bars[1]!)).toBeGreaterThan(reach(dial.bars[0]!))
    expect(dial.dayNumber).toBe(348)
    expect(dial.today).not.toBeNull()
  })

  it('has no today marker in a past year and stacks at most three books a day', () => {
    const dial = buildYearDial(
      2024,
      TODAY,
      [],
      Array.from({ length: 5 }, () => book('2024-05-01')),
    )
    expect(dial.today).toBeNull()
    expect(dial.dayNumber).toBe(366)
    expect(dial.dots).toHaveLength(3)
  })

  it('finds the day under a tap, never one still to come', () => {
    const dial = buildYearDial(2026, TODAY, [day('2026-03-20', 30)], [])
    expect(dialDayAt(2026, TODAY, dial.bars[0]!.to)).toBe('2026-03-20')
    expect(dialDayAt(2026, TODAY, { x: DIAL_SIZE / 2, y: DIAL_SIZE / 2 })).toBeNull()
    expect(dialDayAt(2026, '2026-02-01', dial.bars[0]!.to)).toBeNull()
  })
})

describe('readingNowStats', () => {
  it('compares this week with the same days of last week', () => {
    // 2026-12-14 is a Monday.
    const days = [day('2026-12-14', 33, 17), day('2026-12-07', 60), day('2026-12-08', 500)]
    const stats = readingNowStats(days, TODAY, 1)
    expect(stats).toMatchObject({ todaySeconds: 33 * 60, todaySessions: 17, weekSeconds: 33 * 60 })
    expect(stats.weekChange).toBeCloseTo(-0.45)
  })

  it('has nothing to compare after an empty week', () => {
    expect(readingNowStats([day(TODAY, 5)], TODAY, 1).weekChange).toBeNull()
  })

  it('always gives a weekday to start from', () => {
    expect([0, 1, 6]).toContain(localeWeekStart('en-US'))
    expect(localeWeekStart('not a locale!')).toBe(1)
  })
})

describe('shelfSpines', () => {
  it('stands the oldest first and makes long books thicker', () => {
    const spines = shelfSpines([book('2026-05-01', 900, 'Long'), book('2026-01-01', 120, 'Short')], 'Untitled')
    expect(spines.map((spine) => spine.title)).toEqual(['Short', 'Long'])
    expect(spines[1]!.width).toBeGreaterThan(spines[0]!.width)
  })

  it('counts only pages it knows', () => {
    expect(pagesFinished([book('2026-05-01', 900), book('2026-05-01', null)])).toBe(900)
    expect(pagesFinished([book('2026-05-01', null)])).toBeNull()
  })
})

function achievement(key: string, over: Partial<AchievementItem> = {}): AchievementItem {
  return {
    key,
    category: 'reading',
    name: key,
    rarity: 'common',
    sortOrder: 0,
    earned: false,
    awardedAt: null,
    threshold: 100,
    hidden: false,
    ...over,
  } as AchievementItem
}

describe('achievementOrbit', () => {
  const categories = [
    { key: 'devices', label: 'Devices', earnedCount: 0, totalCount: 1, achievements: [achievement('d')] },
    {
      key: 'reading',
      label: 'Reading',
      earnedCount: 1,
      totalCount: 3,
      achievements: [achievement('a'), achievement('b', { earned: true, awardedAt: '2026-02-01T00:00:00Z' }), achievement('c')],
    },
  ] as AchievementCategoryGroup[]

  it('puts the fullest category outside and earned medals first', () => {
    const rings = achievementOrbit(categories)
    expect(rings.map((ring) => ring.key)).toEqual(['reading', 'devices'])
    expect(rings[0]!.radius).toBeGreaterThan(rings[1]!.radius)
    expect(rings[0]!.dots[0]!.item.key).toBe('b')
    for (const dot of rings.flatMap((ring) => ring.dots)) {
      expect(dot.x).toBeGreaterThan(0)
      expect(dot.x).toBeLessThan(ORBIT_SIZE)
    }
  })

  it('counts what unlocked in a year', () => {
    expect(earnedInYear(categories, TODAY)).toBe(1)
    expect(earnedInYear(categories, '2025-12-14')).toBe(0)
  })
})

describe('expectedUnlock', () => {
  function unlock(groupKey: string, current: number, awardedAt: string | null): ClosestUnlock {
    const next = achievement('two', { threshold: 100 })
    const first = achievement('one', { threshold: 50, earned: awardedAt !== null, awardedAt })
    const display = { type: 'tiered', groupKey, tiers: [first, next] } as unknown as TieredGroup
    return { display, item: next, current, threshold: 100, fraction: current / 100 }
  }

  it('prefers the server estimate, then the pace since the last tier', () => {
    expect(expectedUnlock(unlock('annotator', 75, null), 10, TODAY)).toBe('2026-12-24')
    // 25 in 20 days leaves 25 more: another 20 days.
    expect(expectedUnlock(unlock('annotator', 75, '2026-11-24T10:00:00Z'), null, TODAY)).toBe('2027-01-03')
  })

  it('says nothing rather than guess', () => {
    expect(expectedUnlock(unlock('annotator', 75, null), null, TODAY)).toBeNull()
    expect(expectedUnlock(unlock('annotator', 51, '2020-01-01T00:00:00Z'), null, TODAY)).toBeNull()
    expect(expectedUnlock(unlock('long_book', 75, '2026-11-24T10:00:00Z'), null, TODAY)).toBeNull()
  })

  it('counts a streak a day at a time', () => {
    expect(expectedUnlock(unlock('streak', 95, '2026-11-01T10:00:00Z'), null, TODAY)).toBe('2026-12-19')
  })
})
