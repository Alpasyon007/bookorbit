import { nativePlugin } from '../platform'

/** The Android app's home-screen widget: it shows the book in progress and opens or plays it. */
export const NATIVE_WIDGET_PLUGIN = 'BookOrbitWidget'

export type WidgetBookKind = 'ebook' | 'pdf' | 'comic' | 'audiobook'

export interface WidgetBookReport {
  bookId: number
  title: string | null
  authors: string[]
  /** 0..1, or null when unknown: the widget then keeps the last progress it had for this book. */
  progress: number | null
  /** Same-origin cover path, e.g. `/api/v1/books/2/thumbnail?t=...`, or null when the book has none. */
  coverPath: string | null
  kind: WidgetBookKind
  /** Client route that opens the book where it was left, e.g. `/read/2/7?format=epub`. Must start with `/`. */
  readRoute: string
  /** The book Listen plays without opening the app, or null when there is no audio. */
  listenBookId: number | null
}

/**
 * `reader`: this device just opened the book, which outranks the server's list for a few minutes
 * while progress syncs. `home`: the server's currently-reading list, as Home loaded it.
 */
export type WidgetReportSource = 'reader' | 'home'

export interface BookOrbitWidgetPlugin {
  update(options: WidgetBookReport & { source?: WidgetReportSource }): Promise<void>
  /** Home found nothing in progress on the server. */
  clear(): Promise<void>
}

export function widgetPlugin(): BookOrbitWidgetPlugin | undefined {
  return nativePlugin<BookOrbitWidgetPlugin>(NATIVE_WIDGET_PLUGIN)
}
