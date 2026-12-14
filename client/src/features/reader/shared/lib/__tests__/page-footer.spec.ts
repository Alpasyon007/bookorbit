import { beforeAll, describe, expect, it } from 'vitest'
import { PAGE_FOOTER_STATS, type PageFooterStat } from '@bookorbit/types'
import { i18n } from '@/i18n'
import {
  chapterPagesOf,
  formatPageFooterStat,
  isPresetPageFooter,
  pageFooterPresetSettings,
  pageFooterStatLabelKey,
  pageFooterUsesClock,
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

describe('resolvePageFooter', () => {
  it('follows the footerDisplayMode preset when no side was chosen', () => {
    expect(resolvePageFooter({ footerDisplayMode: 0 })).toEqual({ hidden: false, left: 'bookPage', right: 'bookPercent' })
    expect(resolvePageFooter({ footerDisplayMode: 1 })).toEqual({ hidden: false, left: 'sessionTime', right: 'bookTimeLeft' })
    expect(resolvePageFooter({ footerDisplayMode: 2 })).toEqual({ hidden: false, left: 'chapterNumber', right: 'chapterTimeLeft' })
  })

  it('lets a chosen side win over the preset, one side at a time', () => {
    expect(resolvePageFooter({ footerDisplayMode: 2, footerLeft: 'clock' })).toEqual({ hidden: false, left: 'clock', right: 'chapterTimeLeft' })
  })

  it('falls back to the first preset for unknown modes and stats', () => {
    const layout = resolvePageFooter({ footerDisplayMode: 7 as never, footerRight: 'pagesLeft' as never })
    expect(layout).toEqual({ hidden: false, left: 'bookPage', right: 'bookPercent' })
  })

  it('reads the hidden switch', () => {
    expect(resolvePageFooter({ footerDisplayMode: 0, footerHidden: true }).hidden).toBe(true)
  })
})

describe('presets', () => {
  it('recognises a layout that matches the current preset', () => {
    expect(isPresetPageFooter({ hidden: false, left: 'bookPage', right: 'bookPercent' }, 0)).toBe(true)
    expect(isPresetPageFooter({ hidden: false, left: 'clock', right: 'bookPercent' }, 0)).toBe(false)
  })

  it('writes both sides and shows the footer when moving to a preset', () => {
    expect(pageFooterPresetSettings(2)).toEqual({
      footerDisplayMode: 2,
      footerLeft: 'chapterNumber',
      footerRight: 'chapterTimeLeft',
      footerHidden: false,
    })
  })

  it('needs a clock tick only while a shown side is the clock', () => {
    expect(pageFooterUsesClock({ hidden: false, left: 'clock', right: 'none' })).toBe(true)
    expect(pageFooterUsesClock({ hidden: true, left: 'clock', right: 'none' })).toBe(false)
    expect(pageFooterUsesClock({ hidden: false, left: 'bookPage', right: 'bookPercent' })).toBe(false)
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

  it('leaves page figures blank when the chapter has no pages to count', () => {
    expect(formatPageFooterStat('chapterPage', context({ chapterPages: 0 }), t)).toBe('')
    expect(formatPageFooterStat('chapterPagesLeft', context({ chapterPages: 0 }), t)).toBe('')
  })

  it('falls back to the percentage until a time estimate exists', () => {
    expect(formatPageFooterStat('chapterTimeLeft', context({ timeSection: 0 }), t)).toBe('42%')
    expect(formatPageFooterStat('bookTimeLeft', context({ timeTotal: 0 }), t)).toBe('42%')
  })

  it('has a picker label for every stat', () => {
    for (const stat of PAGE_FOOTER_STATS) {
      expect(i18n.global.te(pageFooterStatLabelKey(stat))).toBe(true)
    }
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
