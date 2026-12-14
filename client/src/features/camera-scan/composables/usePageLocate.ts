import { computed, ref } from 'vue'
import { LOCATE_TEXT_MAX_LENGTH, type BookDetail, type LocateTextMatch } from '@bookorbit/types'
import { api } from '@/lib/api'
import { locateText, ScanError } from '../api/cameraScanApi'
import { pageBookFromDetail, type PageBook } from '../lib/pageBook'
import { drawPhoto, encodeJpeg, PHOTO_LONG_EDGE } from '../lib/photo'
import { passageReaderRoute } from '../lib/scanRoutes'
import { recognizeText } from '../lib/textRecognition'
import { usePhotoPreview, useScanJob } from './useScanJob'

/** Fewer words than this rarely pin one place in a whole book. */
export const MIN_PAGE_WORDS = 6

export function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

/**
 * A printed page to the same passage in the reader's EPUB: the text comes from the device's own
 * recognition or from the reader's typing, the server finds where it sits, and the reader opens there
 * once the reader has seen the excerpt and agreed.
 */
export function usePageLocate() {
  const book = ref<PageBook | null>(null)
  const text = ref('')
  const bookLoad = useScanJob<PageBook | null>()
  const reading = useScanJob<string[] | null>()
  const locating = useScanJob<LocateTextMatch | null>()
  const preview = usePhotoPreview()

  const enoughText = computed(() => wordCount(text.value) >= MIN_PAGE_WORDS)
  const match = computed(() => locating.result.value)
  const readerRoute = computed(() => (book.value && match.value ? passageReaderRoute(book.value, match.value.cfi) : null))

  function chooseBook(next: PageBook | null): void {
    book.value = next
    locating.reset()
  }

  /** A book handed over by a link, such as from its own page. Null when it has no EPUB to search. */
  function loadBook(bookId: number): Promise<PageBook | null> {
    return bookLoad.run(async (signal) => {
      const response = await api(`/api/v1/books/${bookId}`, { signal })
      if (!response.ok) throw new ScanError(response.status === 404 ? 'fileUnavailable' : 'unknown')
      const loaded = pageBookFromDetail((await response.json()) as BookDetail)
      if (!loaded) throw new ScanError('notEpub')
      chooseBook(loaded)
      return loaded
    })
  }

  /** Reads the photo's text into the editable field; null when the device cannot read text. */
  function readPhoto(file: Blob): Promise<string[] | null> {
    locating.reset()
    return reading.run(async () => {
      const canvas = await drawPhoto(file, PHOTO_LONG_EDGE.page)
      const photo = await encodeJpeg(canvas)
      preview.show(photo.blob)
      const lines = await recognizeText(canvas, () => Promise.resolve(photo.base64))
      if (lines) text.value = lines.join('\n')
      return lines
    })
  }

  function locate(): Promise<LocateTextMatch | null> {
    const target = book.value
    const query = text.value.trim().slice(0, LOCATE_TEXT_MAX_LENGTH)
    if (!target || !query) return Promise.resolve(null)
    return locating.run(async (signal) => (await locateText(target.fileId, { text: query }, signal)).match)
  }

  function startOver(): void {
    text.value = ''
    reading.reset()
    locating.reset()
    preview.clear()
  }

  return {
    book,
    text,
    enoughText,
    bookLoadPhase: bookLoad.phase,
    bookLoadFailure: bookLoad.failure,
    readingPhase: reading.phase,
    readingFailure: reading.failure,
    locatePhase: locating.phase,
    locateFailure: locating.failure,
    match,
    readerRoute,
    previewUrl: preview.url,
    chooseBook,
    loadBook,
    readPhoto,
    locate,
    startOver,
  }
}
