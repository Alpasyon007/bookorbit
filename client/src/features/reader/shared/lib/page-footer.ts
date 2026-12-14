import { PAGE_FOOTER_PRESETS, PAGE_FOOTER_STATS, isPageFooterStat, type EpubReaderSettings, type PageFooterStat } from '@bookorbit/types'
import { formatDate, formatPercent } from '@/i18n/formatters'

export type FooterDisplayMode = EpubReaderSettings['footerDisplayMode']

export type PageFooterSettings = Pick<EpubReaderSettings, 'footerDisplayMode' | 'footerLeft' | 'footerRight' | 'footerHidden'>

/** What the in-page footer shows once the stored settings are resolved. */
export interface PageFooterLayout {
  hidden: boolean
  left: PageFooterStat
  right: PageFooterStat
}

/** The figures a footer stat can be drawn from, as the reader knows them at the current page. */
export interface PageFooterContext {
  fraction: number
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

/** The order the side pickers list the stats in: the ones readers ask for first, the older presets after. */
export const PAGE_FOOTER_STAT_OPTIONS: readonly PageFooterStat[] = PAGE_FOOTER_STATS

export function pageFooterStatLabelKey(stat: PageFooterStat): string {
  return `${STAT_LABEL_KEY}.${stat}`
}

function isFooterDisplayMode(value: unknown): value is FooterDisplayMode {
  return value === 0 || value === 1 || value === 2
}

export function resolvePageFooter(settings: Partial<PageFooterSettings>): PageFooterLayout {
  const preset = PAGE_FOOTER_PRESETS[isFooterDisplayMode(settings.footerDisplayMode) ? settings.footerDisplayMode : 0]
  return {
    hidden: settings.footerHidden === true,
    left: isPageFooterStat(settings.footerLeft) ? settings.footerLeft : preset.left,
    right: isPageFooterStat(settings.footerRight) ? settings.footerRight : preset.right,
  }
}

/** True when the footer shows exactly what `mode` would, so moving to the next preset loses nothing the reader chose. */
export function isPresetPageFooter(layout: PageFooterLayout, mode: FooterDisplayMode): boolean {
  const preset = PAGE_FOOTER_PRESETS[mode]
  return layout.left === preset.left && layout.right === preset.right
}

/** The settings that show preset `mode`, writing both sides so they win over any older per-side choice. */
export function pageFooterPresetSettings(mode: FooterDisplayMode): Required<PageFooterSettings> {
  const preset = PAGE_FOOTER_PRESETS[mode]
  return { footerDisplayMode: mode, footerLeft: preset.left, footerRight: preset.right, footerHidden: false }
}

export function pageFooterUsesClock(layout: PageFooterLayout): boolean {
  return !layout.hidden && (layout.left === 'clock' || layout.right === 'clock')
}

export function formatTimeRemaining(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) return ''
  if (minutes < 1) return '< 1 min'
  if (minutes < 60) return `${Math.round(minutes)} min`
  const hours = Math.floor(minutes / 60)
  const remainder = Math.round(minutes % 60)
  if (remainder === 0) return `${hours} hr`
  return `${hours} hr ${remainder} min`
}

export function formatPageFooterStat(stat: PageFooterStat, ctx: PageFooterContext, t: PageFooterTranslate): string {
  const percent = formatPercent(ctx.fraction)
  switch (stat) {
    case 'none':
      return ''
    case 'chapterPage':
      return ctx.chapterPages > 0 ? t(`${VALUE_KEY}.chapterPage`, { current: ctx.chapterPage, total: ctx.chapterPages }) : ''
    case 'chapterPagesLeft':
      return ctx.chapterPages > 0 ? t(`${VALUE_KEY}.chapterPagesLeft`, { count: Math.max(0, ctx.chapterPages - ctx.chapterPage) }) : ''
    case 'chapterTimeLeft':
      return ctx.timeSection > 0 ? t(`${VALUE_KEY}.chapterTimeLeft`, { time: formatTimeRemaining(ctx.timeSection) }) : percent
    case 'bookTimeLeft':
      return ctx.timeTotal > 0 ? t(`${VALUE_KEY}.bookTimeLeft`, { time: formatTimeRemaining(ctx.timeTotal) }) : percent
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
      return t(`${VALUE_KEY}.sessionTime`, { time: formatTimeRemaining(ctx.elapsedMinutes) })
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
