import { beforeAll, describe, expect, it } from 'vitest'
import { PAGE_FOOTER_STATS, type PageFooterStat } from '@bookorbit/types'
import { i18n } from '@/i18n'
import {
  PAGE_FOOTER_STYLES,
  chapterPagesOf,
  formatPageFooterStat,
  isPageFooterStyle,
  pageFooterProgressFraction,
  pageFooterStatLabelKey,
  pageFooterStyleSettings,
  parseGoTo,
  placePageFooterStat,
  resolvePageFooter,
  type PageFooterContext,
  type PageFooterTranslate,
} from '../page-footer'

const t = i18n.global.t as unknown as PageFooterTranslate

beforeAll(() => {
  i18n.global.locale.value = 'en'
})

function context(overrides: Partial<PageFooterContext> = {}): PageFooterContext {
  return {
    fraction: 0.42,
    chapterFraction: 0.25,
    chapterTitle: 'The Long Night',
    chapterPage: 3,
    chapterPages: 12,
    locationCurrent: 119,
    locationTotal: 340,
    sectionCurrent: 4,
    sectionTotal: 20,
    timeSection: 12,
    timeTotal: 185,
    elapsedMinutes: 25,
    now: new Date(2026, 0, 5, 14, 7),
    ...overrides,
  }
}

const DEFAULT_LAYOUT = { hidden: false, left: 'bookPage', center: 'none', right: 'bookPercent', progress: 'none', titleHidden: false }

describe('resolvePageFooter', () => {
  it('shows the page and the percentage until something is chosen', () => {
    expect(resolvePageFooter({})).toEqual(DEFAULT_LAYOUT)
    expect(resolvePageFooter(null)).toEqual(DEFAULT_LAYOUT)
  })

  it('ignores the footer mode the web reader saves', () => {
    expect(resolvePageFooter({ footerDisplayMode: 2 } as never)).toEqual(DEFAULT_LAYOUT)
  })

  it('takes each choice on its own and drops unknown ones', () => {
    expect(resolvePageFooter({ footerLeft: 'clock', footerCenter: 'middle' as never, footerProgress: 'book', chapterTitleHidden: true })).toEqual({
      ...DEFAULT_LAYOUT,
      left: 'clock',
      progress: 'book',
      titleHidden: true,
    })
    expect(resolvePageFooter({ footerHidden: true }).hidden).toBe(true)
  })
})

describe('placePageFooterStat', () => {
  it('puts a stat in the chosen place', () => {
    expect(placePageFooterStat(resolvePageFooter({}), 'center', 'clock')).toEqual({ footerCenter: 'clock' })
  })

  it('trades places with a stat already shown elsewhere', () => {
    expect(placePageFooterStat(resolvePageFooter({}), 'left', 'bookPercent')).toEqual({ footerLeft: 'bookPercent', footerRight: 'bookPage' })
  })

  it('can empty a place beside another empty one', () => {
    expect(placePageFooterStat(resolvePageFooter({}), 'left', 'none')).toEqual({ footerLeft: 'none' })
  })
})

describe('ready-made styles', () => {
  it('matches the style whose settings were saved, until one place changes', () => {
    for (const style of PAGE_FOOTER_STYLES) {
      const settings = pageFooterStyleSettings(style)
      expect(PAGE_FOOTER_STYLES.filter((entry) => isPageFooterStyle(resolvePageFooter(settings), entry))).toEqual([style])
      expect(isPageFooterStyle(resolvePageFooter({ ...settings, footerCenter: 'sessionTime' }), style)).toBe(false)
    }
  })
})

describe('pageFooterProgressFraction', () => {
  it('measures the book or the chapter, and draws nothing when off', () => {
    expect(pageFooterProgressFraction(resolvePageFooter({ footerProgress: 'book' }), context())).toBe(0.42)
    expect(pageFooterProgressFraction(resolvePageFooter({ footerProgress: 'chapter' }), context())).toBe(0.25)
    expect(pageFooterProgressFraction(resolvePageFooter({}), context())).toBeNull()
  })

  it('stays inside the line', () => {
    const layout = resolvePageFooter({ footerProgress: 'chapter' })
    expect(pageFooterProgressFraction(layout, context({ chapterFraction: 1.2 }))).toBe(1)
    expect(pageFooterProgressFraction(layout, context({ chapterFraction: Number.NaN }))).toBe(0)
  })
})

describe('formatPageFooterStat', () => {
  it.each<[PageFooterStat, string]>([
    ['none', ''],
    ['chapterPage', '3 of 12 in chapter'],
    ['chapterPagesLeft', '9 pages left in chapter'],
    ['chapterTimeLeft', '12 min left in chapter'],
    ['bookTimeLeft', '3 hr 5 min left in book'],
    ['bookPercent', '42%'],
    ['chapterTitle', 'The Long Night'],
    ['bookPage', 'Page 120 of 340'],
    ['chapterNumber', 'Chapter 5 of 20'],
    ['sessionTime', 'Reading: 25 min'],
  ])('shows %s', (stat, expected) => {
    expect(formatPageFooterStat(stat, context(), t)).toBe(expected)
  })

  it('shows the time of day for the clock', () => {
    expect(formatPageFooterStat('clock', context(), t)).toMatch(/2:07|14:07/)
  })

  it('counts down to the last page of the chapter', () => {
    expect(formatPageFooterStat('chapterPagesLeft', context({ chapterPage: 11 }), t)).toBe('1 page left in chapter')
    expect(formatPageFooterStat('chapterPagesLeft', context({ chapterPage: 12 }), t)).toBe('Last page in chapter')
  })

  it('carries rounded minutes over into the hour', () => {
    expect(formatPageFooterStat('bookTimeLeft', context({ timeTotal: 179.6 }), t)).toBe('3 hr left in book')
    expect(formatPageFooterStat('chapterTimeLeft', context({ timeSection: 0.4 }), t)).toBe('< 1 min left in chapter')
  })

  it('falls back to the percentage for chapter figures it cannot give', () => {
    expect(formatPageFooterStat('chapterPage', context({ chapterPages: 0 }), t)).toBe('42%')
    expect(formatPageFooterStat('chapterPagesLeft', context({ chapterPages: 0 }), t)).toBe('42%')
    expect(formatPageFooterStat('chapterTimeLeft', context({ timeSection: 0 }), t)).toBe('42%')
    expect(formatPageFooterStat('bookTimeLeft', context({ timeTotal: 0 }), t)).toBe('42%')
  })

  it('has a label for every stat and ready-made style', () => {
    for (const stat of PAGE_FOOTER_STATS) expect(i18n.global.te(pageFooterStatLabelKey(stat))).toBe(true)
    for (const style of PAGE_FOOTER_STYLES) expect(i18n.global.te(`bookorbitpp.readerChrome.footer.style.${style.id}`)).toBe(true)
  })
})

describe('chapterPagesOf', () => {
  it('leaves out the blank pages the paginator lays around a chapter', () => {
    expect(chapterPagesOf({ page: 1, pages: 14 })).toEqual({ chapterPage: 1, chapterPages: 12 })
    expect(chapterPagesOf({ page: 12, pages: 14 })).toEqual({ chapterPage: 12, chapterPages: 12 })
  })

  it('keeps the page inside the chapter while the view settles on a blank page', () => {
    expect(chapterPagesOf({ page: 0, pages: 14 })).toEqual({ chapterPage: 1, chapterPages: 12 })
    expect(chapterPagesOf({ page: 13, pages: 14 })).toEqual({ chapterPage: 12, chapterPages: 12 })
  })

  it('has no pages to count in scrolled flow or before layout', () => {
    expect(chapterPagesOf({ page: 3, pages: 10, scrolled: true })).toEqual({ chapterPage: 0, chapterPages: 0 })
    expect(chapterPagesOf({})).toEqual({ chapterPage: 0, chapterPages: 0 })
    expect(chapterPagesOf(null)).toEqual({ chapterPage: 0, chapterPages: 0 })
  })
})

describe('parseGoTo', () => {
  it('reads a percentage or a page', () => {
    expect(parseGoTo(' 45 ', 340)).toBe(0.45)
    expect(parseGoTo('P171', 340)).toBe(0.5)
  })

  it.each(['', 'abc', '-3', '101', 'p0', 'p341', 'p'])('points nowhere for %j', (raw) => {
    expect(parseGoTo(raw, 340)).toBeNull()
  })

  it('has no pages to go to before the book is counted', () => {
    expect(parseGoTo('p1', 0)).toBeNull()
  })
})
