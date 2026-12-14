import { onBeforeUnmount, watch, type Ref } from 'vue'
import type { BookDetail } from '@bookorbit/types'
import { getFormatGroup } from '@bookorbit/types'
import { isBundledApp } from '../net/server-origin'
import { reportReading, widgetBookFromReader } from './report-reading'

export interface ReaderWidgetReportOptions {
  bookId: number
  fileId: number
  fileFormat: string
  detail: Readonly<Ref<BookDetail | null>>
  /** 0..100. Read only for the formats this view reads itself: the PDF, comic and audiobook readers keep their own progress. */
  percentage?: Readonly<Ref<number>>
  /** False in peek mode, which records nothing. */
  enabled: Readonly<Ref<boolean>>
}

/**
 * Tells the Android home-screen widget which book this reader shows: once its details load, when the
 * app goes to the background (the moment the widget comes into view) and when the reader closes.
 * Does nothing in a browser.
 */
export function useReaderWidgetReport(options: ReaderWidgetReportOptions): void {
  if (!isBundledApp() || !Number.isSafeInteger(options.bookId) || options.bookId <= 0) return
  const percentage = getFormatGroup(options.fileFormat) === 'epub' ? options.percentage : undefined

  function report() {
    const detail = options.detail.value
    if (!detail || !options.enabled.value) return
    void reportReading(
      widgetBookFromReader({
        bookId: options.bookId,
        fileId: options.fileId,
        fileFormat: options.fileFormat,
        detail,
        percentage: percentage?.value ?? null,
      }),
    )
  }

  function handleVisibilityChange() {
    if (document.visibilityState === 'hidden') report()
  }

  watch(options.detail, report, { immediate: true })
  document.addEventListener('visibilitychange', handleVisibilityChange)
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', handleVisibilityChange)
    report()
  })
}
