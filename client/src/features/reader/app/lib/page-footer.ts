import {
  PAGE_FOOTER_STATS,
  isPageFooterProgress,
  isPageFooterStat,
  type EpubReaderSettings,
  type PageFooterProgress,
  type PageFooterStat,
} from '@bookorbit/types'
import { formatDate, formatPercent } from '@/i18n/formatters'
import { formatTimeRemaining } from '@/features/reader/shared/composables/useReaderProgress'

export type PageFooterSettings = Pick<
  EpubReaderSettings,
  'footerLeft' | 'footerCenter' | 'footerRight' | 'footerProgress' | 'footerHidden' | 'chapterTitleHidden'
>

export const PAGE_FOOTER_SLOTS = ['left', 'center', 'right'] as const

export type PageFooterSlot = (typeof PAGE_FOOTER_SLOTS)[number]

/** The page footer and chapter title as the app shows them once the stored settings are resolved. */
export interface PageFooterLayout extends Record<PageFooterSlot, PageFooterStat> {
  hidden: boolean
  progress: PageFooterProgress
  titleHidden: boolean
}

/** The figures a footer stat can be drawn from, as the reader knows them at the current page. */
export interface PageFooterContext {
  fraction: number
  /** How far through the current chapter the page is, 0 to 1. */
  chapterFraction: number
  chapterTitle: string
  /** 1-based page within the current chapter, 0 when unknown. */
  chapterPage: number
  /** Pages the current chapter spans, 0 when unknown (scrolled flow, fixed layout). */
  chapterPages: number
  locationCurrent: number
  locationTotal: number
  sectionCurrent: number
  sectionTotal: number
  /** Minutes left in the chapter and in the book, as foliate estimates them. */
  timeSection: number
  timeTotal: number
  elapsedMinutes: number
  now: Date
}

export type PageFooterTranslate = (key: string, named: Record<string, unknown>) => string

const VALUE_KEY = 'bookorbitpp.readerChrome.footer.value'
const STAT_LABEL_KEY = 'bookorbitpp.readerChrome.footer.stat'

const SLOT_SETTING = { left: 'footerLeft', center: 'footerCenter', right: 'footerRight' } as const satisfies Record<
  PageFooterSlot,
  keyof PageFooterSettings
>

const DEFAULT_SLOTS: Record<PageFooterSlot, PageFooterStat> = { left: 'bookPage', center: 'none', right: 'bookPercent' }

export type PageFooterStyle = Record<PageFooterSlot, PageFooterStat> & { id: string; progress: PageFooterProgress }

/** Ready-made footers, each one tap away in the editor. */
export const PAGE_FOOTER_STYLES: readonly PageFooterStyle[] = [
  { id: 'pages', ...DEFAULT_SLOTS, progress: 'none' },
  { id: 'chapter', left: 'chapterTitle', center: 'none', right: 'chapterPagesLeft', progress: 'chapter' },
  { id: 'time', left: 'clock', center: 'none', right: 'chapterTimeLeft', progress: 'none' },
  { id: 'minimal', left: 'none', center: 'bookPercent', right: 'none', progress: 'book' },
]

/** The order the editor lists the stats in, with the empty choice last. */
export const PAGE_FOOTER_STAT_OPTIONS: readonly PageFooterStat[] = [...PAGE_FOOTER_STATS.filter((stat) => stat !== 'none'), 'none']

export function pageFooterStatLabelKey(stat: PageFooterStat): string {
  return `${STAT_LABEL_KEY}.${stat}`
}

export function resolvePageFooter(settings: Partial<PageFooterSettings> | null | undefined): PageFooterLayout {
  const slot = (name: PageFooterSlot) => {
    const value = settings?.[SLOT_SETTING[name]]
    return isPageFooterStat(value) ? value : DEFAULT_SLOTS[name]
  }
  return {
    hidden: settings?.footerHidden === true,
    left: slot('left'),
    center: slot('center'),
    right: slot('right'),
    progress: isPageFooterProgress(settings?.footerProgress) ? settings.footerProgress : 'none',
    titleHidden: settings?.chapterTitleHidden === true,
  }
}

/** The settings that put `stat` in `slot`. A stat shown elsewhere trades places, so none is ever shown twice. */
export function placePageFooterStat(layout: PageFooterLayout, slot: PageFooterSlot, stat: PageFooterStat): Partial<PageFooterSettings> {
  const patch: Partial<PageFooterSettings> = { [SLOT_SETTING[slot]]: stat }
  const other = stat === 'none' ? undefined : PAGE_FOOTER_SLOTS.find((name) => name !== slot && layout[name] === stat)
  if (other) patch[SLOT_SETTING[other]] = layout[slot]
  return patch
}

/** Writes every place, so the style wins over whatever was chosen before it. */
export function pageFooterStyleSettings(style: PageFooterStyle): Partial<PageFooterSettings> {
  return { footerLeft: style.left, footerCenter: style.center, footerRight: style.right, footerProgress: style.progress }
}

export function isPageFooterStyle(layout: PageFooterLayout, style: PageFooterStyle): boolean {
  return PAGE_FOOTER_SLOTS.every((slot) => layout[slot] === style[slot]) && layout.progress === style.progress
}

export function pageFooterUsesClock(layout: PageFooterLayout): boolean {
  return !layout.hidden && PAGE_FOOTER_SLOTS.some((slot) => layout[slot] === 'clock')
}

/** How much of the progress line is filled, 0 to 1, or null when the footer draws none. */
export function pageFooterProgressFraction(layout: PageFooterLayout, ctx: PageFooterContext): number | null {
  if (layout.progress === 'none') return null
  const fraction = layout.progress === 'book' ? ctx.fraction : ctx.chapterFraction
  return Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0
}

/** Whole minutes first: split into hours unrounded, 179.6 minutes would read "2 hr 60 min". */
function durationText(minutes: number): string {
  return formatTimeRemaining(minutes < 1 ? minutes : Math.round(minutes))
}

/** Chapter figures that do not exist while scrolling, or are not known yet, become the percentage rather than a gap. */
export function formatPageFooterStat(stat: PageFooterStat, ctx: PageFooterContext, t: PageFooterTranslate): string {
  const percent = formatPercent(ctx.fraction)
  switch (stat) {
    case 'none':
      return ''
    case 'chapterPage':
      return ctx.chapterPages > 0 ? t(`${VALUE_KEY}.chapterPage`, { current: ctx.chapterPage, total: ctx.chapterPages }) : percent
    case 'chapterPagesLeft':
      return ctx.chapterPages > 0 ? t(`${VALUE_KEY}.chapterPagesLeft`, { count: Math.max(0, ctx.chapterPages - ctx.chapterPage) }) : percent
    case 'chapterTimeLeft':
      return ctx.timeSection > 0 ? t(`${VALUE_KEY}.chapterTimeLeft`, { time: durationText(ctx.timeSection) }) : percent
    case 'bookTimeLeft':
      return ctx.timeTotal > 0 ? t(`${VALUE_KEY}.bookTimeLeft`, { time: durationText(ctx.timeTotal) }) : percent
    case 'bookPercent':
      return percent
    case 'chapterTitle':
      return ctx.chapterTitle
    case 'clock':
      return formatDate(ctx.now, { hour: 'numeric', minute: '2-digit' })
    case 'bookPage':
      return ctx.locationTotal > 0 ? t(`${VALUE_KEY}.bookPage`, { current: ctx.locationCurrent + 1, total: ctx.locationTotal }) : ''
    case 'chapterNumber':
      return ctx.sectionTotal > 0 ? t(`${VALUE_KEY}.chapterNumber`, { current: ctx.sectionCurrent + 1, total: ctx.sectionTotal }) : ''
    case 'sessionTime':
      return t(`${VALUE_KEY}.sessionTime`, { time: durationText(ctx.elapsedMinutes) })
  }
}

/**
 * The page the paginator shows within its section. It lays a blank page out before and after the
 * text, so `pages` counts two that are never read and the first readable page is `page` 1.
 */
export function chapterPagesOf(renderer: { page?: unknown; pages?: unknown; scrolled?: unknown } | null | undefined): {
  chapterPage: number
  chapterPages: number
} {
  if (!renderer || renderer.scrolled === true) return { chapterPage: 0, chapterPages: 0 }
  const pages = typeof renderer.pages === 'number' && Number.isFinite(renderer.pages) ? renderer.pages - 2 : 0
  const page = typeof renderer.page === 'number' && Number.isFinite(renderer.page) ? renderer.page : 0
  if (pages <= 0) return { chapterPage: 0, chapterPages: 0 }
  return { chapterPage: Math.min(Math.max(page, 1), pages), chapterPages: pages }
}

/** Plausible figures for choosing a footer where no book is open. */
export function samplePageFooterContext(chapterTitle: string): PageFooterContext {
  return {
    fraction: 0.34,
    chapterFraction: 0.25,
    chapterTitle,
    chapterPage: 3,
    chapterPages: 12,
    locationCurrent: 111,
    locationTotal: 328,
    sectionCurrent: 6,
    sectionTotal: 21,
    timeSection: 9,
    timeTotal: 245,
    elapsedMinutes: 18,
    now: new Date(),
  }
}

/** Where a typed "45" (percent) or "p123" (page) points, 0 to 1, or null when it points nowhere. */
export function parseGoTo(raw: string, locationTotal: number): number | null {
  const text = raw.trim().toLowerCase()
  if (text.startsWith('p')) {
    const page = Number.parseInt(text.slice(1), 10)
    return locationTotal > 0 && page >= 1 && page <= locationTotal ? (page - 1) / locationTotal : null
  }
  const percent = Number.parseFloat(text)
  return percent >= 0 && percent <= 100 ? percent / 100 : null
}
