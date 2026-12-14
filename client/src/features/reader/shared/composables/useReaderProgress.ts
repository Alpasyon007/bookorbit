import { computed, onUnmounted, ref, toValue, unref, type MaybeRef, type MaybeRefOrGetter, type Ref } from 'vue'
import type { ReadingProgressWrite, ReadingProgressWriteResponse } from '@bookorbit/types'
import { i18n } from '@/i18n'
import { fetchFileProgress, saveReadingProgress, type FlatReadingProgress } from '@/lib/reading-progress'
import { offlineCopyOf } from '@/features/offline/lib/offline-files'
import { isNetworkFailure, isServerUnavailable, noteServerDate } from '@/features/offline/lib/offline-network'
import { offlineFileProgress, queueProgressWrite, rememberFileProgress, withPendingProgress } from '@/features/offline/lib/offline-progress'
import { flushOfflineQueue } from '@/features/offline/lib/offline-sync'
import type { FoliateRenderer, RelocateDetail } from '../../epub/composables/useFoliate'
import {
  chapterPagesOf,
  formatPageFooterStat,
  isPresetPageFooter,
  resolvePageFooter,
  type FooterDisplayMode,
  type PageFooterContext,
  type PageFooterLayout,
  type PageFooterTranslate,
} from '../lib/page-footer'

export type { FooterDisplayMode } from '../lib/page-footer'
export { formatTimeRemaining } from '../lib/page-footer'

export interface ReaderProgressOptions {
  trackingEnabled?: MaybeRef<boolean>
  /** Where a narrated sentence starts in the narration, in seconds, or null when it cannot be placed. */
  narrationSeconds?: (fragment: string, sectionIndex: number | null) => Promise<number | null>
  /** Told when a narration save was held back because another device sent the narration well behind it. */
  onNarrationMovedBack?: (position: NewerPosition) => void
  /** What the in-page footer shows; without it the footer follows `footerMode`'s preset. */
  pageFooter?: MaybeRefOrGetter<PageFooterLayout>
  /** Told when the reader moves the footer to the next preset, so the choice can be saved. */
  onFooterModeCycled?: (mode: FooterDisplayMode) => void
}

/** How far behind the sentence being saved another device must send narration for the save to wait. */
const NARRATION_MOVED_BACK_SECONDS = 30

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function normalizeString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function normalizeFraction(value: unknown): number | null {
  const parsed = finiteNumber(value)
  return parsed === null ? null : clamp(parsed, 0, 1)
}

function normalizePercentage(value: unknown): number | null {
  const parsed = finiteNumber(value)
  return parsed === null ? null : clamp(parsed, 0, 100)
}

function normalizeNullablePercentage(value: unknown): number | null {
  return normalizePercentage(value)
}

function normalizePageNumber(value: unknown): number | null {
  const parsed = finiteNumber(value)
  return parsed === null || parsed < 0 ? null : parsed
}

/** A position another device saved while this reader was open: the server's row, and when it moved. */
export interface NewerPosition {
  percentage: number
  stamp: number
  data: Record<string, unknown>
}

function serverTime(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** When the row's positions last moved, on the server's clock; the row's own stamp before the split. */
function positionStamp(data: Record<string, unknown>): number {
  const text = serverTime(data.textUpdatedAt)
  const narration = serverTime(data.narrationUpdatedAt)
  if (text === null && narration === null) return serverTime(data.updatedAt) ?? 0
  return Math.max(text ?? 0, narration ?? 0)
}

export function useReaderProgress(
  bookId: number,
  fileId: number,
  elapsedMinutes: Ref<number>,
  initialFooterMode: FooterDisplayMode = 0,
  options: ReaderProgressOptions = {},
) {
  const cfi = ref<string | null>(null)
  const pageNumber = ref<number | null>(null)
  const percentage = ref(0)
  const koboLocationSource = ref<string | null>(null)
  const koboLocationType = ref<string | null>(null)
  const koboLocationValue = ref<string | null>(null)
  const koboContentSourceProgressPercent = ref<number | null>(null)
  const koreaderProgress = ref<string | null>(null)
  const positionSeconds = ref<number | null>(null)
  const mediaOverlayFragment = ref<string | null>(null)
  const mediaOverlaySectionIndex = ref<number | null>(null)
  // Which of the file's two positions the pending save moved. They share one record, and the
  // server needs telling so a narration position cannot drag the text one backwards to meet it.
  const pendingSource = ref<'text' | 'narration'>('text')
  const chapterTitle = ref('')
  const sectionIndex = ref(0)
  const totalSections = ref(0)
  const fraction = ref(0)

  const locationCurrent = ref(0)
  const locationTotal = ref(0)
  const sectionCurrent = ref(0)
  const sectionTotal = ref(0)
  const timeSection = ref(0)
  const timeTotal = ref(0)

  const footerMode = ref<FooterDisplayMode>(initialFooterMode)
  const footerLayout = computed<PageFooterLayout>(() =>
    options.pageFooter ? toValue(options.pageFooter) : resolvePageFooter({ footerDisplayMode: footerMode.value }),
  )
  const trackingEnabled = options.trackingEnabled ?? true

  let saveTimer: ReturnType<typeof setTimeout> | null = null
  let saving = false
  let hadSavedPosition = false
  let lastValidPercentage = 0
  // The newest write to the row this reader has read or made, on the server's clock. Anything
  // newer came from another device.
  let knownServerStamp = 0
  // The narration marker that write left on the row; null after a page turn, which the server may
  // have carried narration along with. `Date` counts whole seconds, so a row inside that second
  // holding another marker was written by another device just after this one.
  let knownNarrationFragment: string | null = null
  let adoptingNewerPosition = false
  let downloaded: Promise<boolean> | null = null

  onUnmounted(() => {
    if (saveTimer) clearTimeout(saveTimer)
  })

  function updatePercentage(value: unknown, fallback = lastValidPercentage): number {
    const normalized = normalizePercentage(value) ?? fallback
    percentage.value = normalized
    lastValidPercentage = normalized
    return normalized
  }

  const hasMediaOverlayProgress = computed(
    () => (!!mediaOverlayFragment.value && mediaOverlaySectionIndex.value !== null) || (positionSeconds.value != null && positionSeconds.value > 0),
  )

  /** The server's position with any still unsent offline one laid over it; offline, the device's last known one. */
  async function readPosition(): Promise<FlatReadingProgress | null> {
    try {
      return await withPendingProgress(fileId, await fetchFileProgress(fileId))
    } catch (error) {
      if (!isNetworkFailure(error)) throw error
      return offlineFileProgress(fileId)
    }
  }

  async function load() {
    if (!unref(trackingEnabled)) return
    const data = await readPosition()
    if (!data) return
    hadSavedPosition =
      normalizeString(data.cfi) !== null ||
      normalizeString(data.koboLocationValue) !== null ||
      normalizeString(data.koreaderProgress) !== null ||
      (typeof data.percentage === 'number' && data.percentage > 0)
    applyServerProgress(data)
    knownServerStamp = positionStamp(data)
    knownNarrationFragment = normalizeString(data.mediaOverlayFragment)
  }

  function applyServerProgress(data: Record<string, unknown>) {
    cfi.value = normalizeString(data.cfi)
    pageNumber.value = normalizePageNumber(data.pageNumber)
    updatePercentage(data.percentage, 0)
    koboLocationSource.value = normalizeString(data.koboLocationSource)
    koboLocationType.value = normalizeString(data.koboLocationType)
    koboLocationValue.value = normalizeString(data.koboLocationValue)
    koboContentSourceProgressPercent.value = normalizeNullablePercentage(data.koboContentSourceProgressPercent)
    koreaderProgress.value = normalizeString(data.koreaderProgress)
    positionSeconds.value = typeof data.positionSeconds === 'number' ? data.positionSeconds : null
    mediaOverlayFragment.value = typeof data.mediaOverlayFragment === 'string' ? data.mediaOverlayFragment : null
    mediaOverlaySectionIndex.value = typeof data.mediaOverlaySectionIndex === 'number' ? data.mediaOverlaySectionIndex : null
  }

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer)
    if (!unref(trackingEnabled)) return
    saveTimer = setTimeout(() => {
      saveTimer = null
      void save()
    }, 2000)
  }

  function onRelocate(detail: RelocateDetail, source: 'text' | 'narration' = 'text') {
    cfi.value = normalizeString(detail?.cfi)
    const relocatedFraction = normalizeFraction(detail?.fraction)
    if (relocatedFraction !== null) {
      fraction.value = relocatedFraction
      updatePercentage(relocatedFraction * 100)
    }
    koboLocationSource.value = normalizeString(detail?.source)
    koboLocationValue.value = normalizeString(detail?.koboLocationValue)
    koboLocationType.value = koboLocationValue.value ? (normalizeString(detail?.koboLocationType) ?? 'KoboSpan') : null
    koboContentSourceProgressPercent.value = normalizeNullablePercentage(detail?.contentSourceProgressPercent)
    koreaderProgress.value = normalizeString(detail?.koreaderProgress)
    const hasSaveableLocation =
      relocatedFraction !== null || cfi.value !== null || koboLocationValue.value !== null || koreaderProgress.value !== null
    chapterTitle.value = detail?.tocItem?.label ?? ''
    sectionIndex.value = detail?.section?.current ?? detail?.index ?? 0
    totalSections.value = detail?.section?.total ?? detail?.total ?? 0

    locationCurrent.value = detail?.location?.current ?? 0
    locationTotal.value = detail?.location?.total ?? 0
    sectionCurrent.value = detail?.section?.current ?? 0
    sectionTotal.value = detail?.section?.total ?? 0
    timeSection.value = detail?.time?.section ?? 0
    timeTotal.value = detail?.time?.total ?? 0

    if (!hasSaveableLocation) {
      if (saveTimer) clearTimeout(saveTimer)
      return
    }
    // Opening at a position a device saved, or reflowing the page, moves no reader. Saving the
    // page start the view lands on would pull every other device back to it (#1136). A reflow
    // under paused narration would also restamp its old sentence as just narrated.
    const repositionOnly = (detail?.restoring === true && hadSavedPosition) || adoptingNewerPosition || detail?.reason === 'anchor'
    if (repositionOnly) return
    pendingSource.value = source
    scheduleSave()
  }

  function setMediaOverlayProgress(fragment: string, section: number, seconds: number | null = null) {
    mediaOverlayFragment.value = fragment
    mediaOverlaySectionIndex.value = section
    positionSeconds.value = seconds
    pendingSource.value = 'narration'
    scheduleSave()
  }

  async function save() {
    if (!unref(trackingEnabled)) return
    saving = true
    try {
      if (pendingSource.value === 'narration') {
        const movedBack = await narrationMovedBack()
        if (movedBack) {
          options.onNarrationMovedBack?.(movedBack)
          return
        }
      }
      const safePercentage = updatePercentage(percentage.value)
      const savedFragment = pendingSource.value === 'narration' ? mediaOverlayFragment.value : null
      noteOwnWrite(await postProgress(safePercentage), savedFragment)
    } finally {
      saving = false
    }
  }

  /**
   * The server's position when another device sent narration well behind the sentence about to be
   * saved, a reset or a return to an earlier passage, since this reader last read or wrote it.
   * Read-aloud saves every few sentences, so a reset made elsewhere while it played was overwritten
   * by the next one and nobody was asked. A move ahead is not held: this narration is the newer place.
   */
  async function narrationMovedBack(): Promise<NewerPosition | null> {
    const secondsOf = options.narrationSeconds
    const fragment = mediaOverlayFragment.value
    if (!secondsOf || !fragment) return null
    const data = await fetchFileProgress(fileId).catch(() => null)
    if (!data) return null
    const stamp = positionStamp(data)
    const serverFragment = normalizeString(data.mediaOverlayFragment)
    if (!serverFragment || serverFragment === fragment) return null
    if (stamp <= knownServerStamp && (knownNarrationFragment === null || serverFragment === knownNarrationFragment)) return null
    const serverSection = typeof data.mediaOverlaySectionIndex === 'number' ? data.mediaOverlaySectionIndex : null
    const [serverAt, savingAt] = await Promise.all([secondsOf(serverFragment, serverSection), secondsOf(fragment, mediaOverlaySectionIndex.value)])
    if (serverAt === null || savingAt === null || serverAt >= savingAt - NARRATION_MOVED_BACK_SECONDS) return null
    return { percentage: normalizePercentage(data.percentage) ?? 0, stamp, data }
  }

  /**
   * The write lands with a server stamp no later than the response's `Date`, which counts whole
   * seconds, so the next second covers it.
   */
  function noteOwnWrite(res: Response | undefined, narrationFragment: string | null) {
    const date = serverTime(res?.headers?.get?.('Date') ?? null)
    if (date === null) return
    knownServerStamp = Math.max(knownServerStamp, date + 1000)
    knownNarrationFragment = narrationFragment
  }

  /** Keeps a downloaded file's saved position on the device, so it reopens there offline. */
  async function rememberSaved(response: Response) {
    downloaded ??= offlineCopyOf(fileId).then(Boolean)
    if (!(await downloaded)) return
    const body = (await response.json().catch(() => null)) as ReadingProgressWriteResponse | null
    const entry = body?.results?.[0]?.progress
    if (entry) await rememberFileProgress(entry)
  }

  /** Sends the write; one the server cannot take now waits on the device and goes out when it can. */
  async function postProgress(safePercentage: number): Promise<Response | undefined> {
    const write = buildWrite(safePercentage)
    let response: Response
    try {
      response = await saveReadingProgress(write)
    } catch (error) {
      if (!isNetworkFailure(error)) throw error
      await queueProgressWrite(write)
      return undefined
    }
    if (isServerUnavailable(response.status)) {
      await queueProgressWrite(write)
      return response
    }
    if (response.ok) {
      noteServerDate(response)
      void rememberSaved(response).catch(() => {})
      void flushOfflineQueue().catch(() => {})
    }
    return response
  }

  function buildWrite(safePercentage: number): ReadingProgressWrite {
    return {
      fileId,
      kind: pendingSource.value,
      percentage: safePercentage,
      text: { cfi: cfi.value, page: normalizePageNumber(pageNumber.value) },
      kobo: {
        source: koboLocationSource.value,
        type: koboLocationType.value,
        value: koboLocationValue.value,
        contentPercent: normalizeNullablePercentage(koboContentSourceProgressPercent.value),
      },
      koreader: koreaderProgress.value,
      // Left out of a page turn, which says nothing about narration: sent along, the marker this
      // reader read when it opened went back over a newer one another device had saved since.
      ...(pendingSource.value === 'narration'
        ? {
            narration: {
              seconds: positionSeconds.value,
              fragment: mediaOverlayFragment.value,
              sectionIndex: mediaOverlaySectionIndex.value,
            },
          }
        : {}),
    }
  }

  /**
   * The server's position when another device moved it since this reader last read or wrote it,
   * so a reader left open can offer it instead of saving its old page over it. Nothing is asked
   * while a save is waiting: this reader is about to speak for the position itself.
   */
  async function checkForNewerPosition(): Promise<NewerPosition | null> {
    if (!unref(trackingEnabled) || saveTimer || saving) return null
    const data = await fetchFileProgress(fileId).catch((error: unknown) => {
      if (isNetworkFailure(error)) return null
      throw error
    })
    if (!data || saveTimer || saving) return null
    const stamp = positionStamp(data)
    if (stamp <= knownServerStamp) return null
    if (normalizeString(data.cfi) === cfi.value && normalizeString(data.mediaOverlayFragment) === mediaOverlayFragment.value) {
      knownServerStamp = stamp
      knownNarrationFragment = mediaOverlayFragment.value
      return null
    }
    return { percentage: normalizePercentage(data.percentage) ?? 0, stamp, data }
  }

  /** Takes the newer position, both text and narration, and lets `navigate` go there without saving it back. */
  async function adoptNewerPosition(position: NewerPosition, navigate: () => Promise<void>) {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = null
    applyServerProgress(position.data)
    knownServerStamp = Math.max(knownServerStamp, position.stamp)
    knownNarrationFragment = normalizeString(position.data.mediaOverlayFragment)
    adoptingNewerPosition = true
    try {
      await navigate()
    } finally {
      adoptingNewerPosition = false
    }
  }

  /** Keeps this reader's page over the one it turned down, and saves it so other devices follow. */
  async function keepCurrentPosition(position: NewerPosition, source: 'text' | 'narration' = 'text') {
    knownServerStamp = Math.max(knownServerStamp, position.stamp)
    knownNarrationFragment = normalizeString(position.data.mediaOverlayFragment)
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = null
    pendingSource.value = source
    await save()
  }

  function cycleFooterMode() {
    footerMode.value = ((footerMode.value + 1) % 3) as FooterDisplayMode
    options.onFooterModeCycled?.(footerMode.value)
  }

  function footerContext(renderer: FoliateRenderer): PageFooterContext {
    return {
      fraction: fraction.value,
      chapterTitle: chapterTitle.value,
      ...chapterPagesOf(renderer),
      locationCurrent: locationCurrent.value,
      locationTotal: locationTotal.value,
      sectionCurrent: sectionCurrent.value,
      sectionTotal: sectionTotal.value,
      timeSection: timeSection.value,
      timeTotal: timeTotal.value,
      elapsedMinutes: elapsedMinutes.value,
      now: new Date(),
    }
  }

  function buildFooterContent(renderer: FoliateRenderer): { left: string; right: string } {
    const layout = footerLayout.value
    const ctx = footerContext(renderer)
    const t = i18n.global.t as unknown as PageFooterTranslate
    return { left: formatPageFooterStat(layout.left, ctx, t), right: formatPageFooterStat(layout.right, ctx, t) }
  }

  function updateHeadsFeet(renderer: FoliateRenderer, theme: { fg: string; bg: string }) {
    if (!renderer || !renderer.heads?.length) return

    const columnCount = renderer.heads.length
    const isSingleColumn = columnCount === 1
    const DEFAULT_FONT_SIZE = '0.875rem'

    const buildStyle = () => {
      const base = `width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 1rem; font-size: ${DEFAULT_FONT_SIZE}; font-family: inherit;`
      return `${base} color: ${theme.fg};`
    }

    const style = buildStyle()

    renderer.heads.forEach((headEl: HTMLElement, index: number) => {
      if (!headEl) return
      headEl.style.visibility = 'visible'
      const div = document.createElement('div')
      div.style.cssText = style

      if (isSingleColumn) {
        const spacer = document.createElement('span')
        const chapterSpan = document.createElement('span')
        chapterSpan.textContent = chapterTitle.value || ''
        chapterSpan.style.textAlign = 'right'
        div.style.justifyContent = 'left'
        div.appendChild(spacer)
        div.appendChild(chapterSpan)
      } else {
        if (index === 0) {
          const chapterSpan = document.createElement('span')
          chapterSpan.textContent = chapterTitle.value || ''
          chapterSpan.style.textAlign = 'left'
          div.appendChild(chapterSpan)
        }
      }

      headEl.replaceChildren(div)
    })

    if (!renderer.feet?.length) return

    if (footerLayout.value.hidden) {
      renderer.feet.forEach((footEl: HTMLElement) => footEl?.replaceChildren())
      return
    }

    const { left, right } = buildFooterContent(renderer)
    const totalCols = renderer.feet.length
    // A tap on the footer moves through the presets; once the reader picks the sides themselves a
    // stray tap near the page edge must not throw that choice away.
    const tapCycles = isPresetPageFooter(footerLayout.value, footerMode.value)

    const sideSpan = (text: string, align: 'left' | 'right') => {
      const span = document.createElement('span')
      span.textContent = text
      span.style.textAlign = align
      span.style.minWidth = '0'
      span.style.overflow = 'hidden'
      span.style.textOverflow = 'ellipsis'
      span.style.whiteSpace = 'nowrap'
      return span
    }

    renderer.feet.forEach((footEl: HTMLElement, index: number) => {
      if (!footEl) return
      const div = document.createElement('div')
      div.style.cssText = style
      if (tapCycles) {
        div.style.cursor = 'pointer'
        div.addEventListener('click', (e) => {
          e.stopPropagation()
          cycleFooterMode()
          updateHeadsFeet(renderer, theme)
        })
      }

      if (isSingleColumn) {
        div.appendChild(sideSpan(left, 'left'))
        div.appendChild(sideSpan(right, 'right'))
      } else {
        if (index === 0) {
          div.appendChild(sideSpan(left, 'left'))
          div.appendChild(document.createElement('span'))
        } else if (index === totalCols - 1) {
          div.appendChild(document.createElement('span'))
          div.appendChild(sideSpan(right, 'right'))
        }
      }

      footEl.replaceChildren(div)
    })
  }

  return {
    cfi,
    pageNumber,
    percentage,
    positionSeconds,
    mediaOverlayFragment,
    mediaOverlaySectionIndex,
    hasMediaOverlayProgress,
    koboLocationSource,
    koboLocationType,
    koboLocationValue,
    koboContentSourceProgressPercent,
    koreaderProgress,
    chapterTitle,
    sectionIndex,
    totalSections,
    fraction,
    locationCurrent,
    locationTotal,
    sectionCurrent,
    sectionTotal,
    timeSection,
    timeTotal,
    footerMode,
    footerLayout,
    load,
    checkForNewerPosition,
    adoptNewerPosition,
    keepCurrentPosition,
    onRelocate,
    setMediaOverlayProgress,
    save,
    cycleFooterMode,
    updateHeadsFeet,
  }
}
