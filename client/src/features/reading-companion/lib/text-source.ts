/**
 * Where a reader's text comes from. The server only takes passages plus the file id: there is no
 * locator in the request, so each reader format supplies text that ends at the page on screen and
 * the companion picks passages from it. EPUB uses `createEpubTextSource`; page-based formats with a
 * text layer (PDF, DjVu) can use `createPagedTextSource`. Comic archives have no text to send.
 */

export interface CompanionPosition {
  /** Index of the section (EPUB spine item) or page on screen. */
  index: number
  /** Title of the chapter on screen, when the book has one. */
  chapterLabel: string | null
  /** How far through the book, from 0 to 1, when known. */
  fraction: number | null
}

/** A stretch of the book with one heading: a chapter from the table of contents, or a page range. */
export interface CompanionChapter {
  /** Stable within one file, used to remember notes on it. */
  key: string
  label: string | null
  /** Position of the chapter in reading order, from 1. */
  ordinal: number
}

export interface ReadingCompanionTextSource {
  /** The reader's place, or null before the book has opened a page. */
  position(): CompanionPosition | null
  /** The book's language as a BCP 47 code. */
  bookLanguage(): string
  /** Everything read so far in reading order, the last stretch ending at the page on screen. */
  textSoFar(): Promise<string[]>
  /** At least `chars` characters (when there are that many) of the latest text read, ending at the page on screen. */
  recentText(chars: number): Promise<string>
  /** The chapter on screen, from its start to the end of the page on screen. */
  chapterSoFar(): Promise<string>
  /** Chapters finished before the one on screen, in reading order. */
  finishedChapters(): Promise<CompanionChapter[]>
  /** The whole text of a finished chapter. */
  chapterText(key: string): Promise<string>
}

export interface PagedTextSourceOptions {
  pageCount: () => number
  /** Zero-based page on screen, or null while nothing is shown. */
  currentPage: () => number | null
  pageText: (pageIndex: number) => Promise<string>
  bookLanguage: () => string
  /** Pages grouped under one heading when the file has no outline. */
  pagesPerChapter?: number
  /** How many pages before the current one a whole-book search reads, newest first. */
  maxPagesRead?: number
  chapterLabel?: (firstPage: number, lastPage: number) => string | null
}

const DEFAULT_PAGES_PER_CHAPTER = 10
/** Page text costs a request per page on some formats, so a whole-book scan stays bounded. */
const DEFAULT_MAX_PAGES_READ = 150
const PAGE_FETCH_CONCURRENCY = 4

/**
 * A text source for page-based readers. The page on screen counts as read in full, as there is no
 * finer position than the page. Page texts are cached for the life of the source.
 */
export function createPagedTextSource(options: PagedTextSourceOptions): ReadingCompanionTextSource {
  const perChapter = Math.max(1, options.pagesPerChapter ?? DEFAULT_PAGES_PER_CHAPTER)
  const maxRead = Math.max(1, options.maxPagesRead ?? DEFAULT_MAX_PAGES_READ)
  const cache = new Map<number, Promise<string>>()

  function page(index: number): Promise<string> {
    let text = cache.get(index)
    if (!text) {
      text = options.pageText(index).catch((error: unknown) => {
        cache.delete(index)
        throw error
      })
      cache.set(index, text)
    }
    return text
  }

  async function pages(from: number, to: number): Promise<string[]> {
    const indexes = Array.from({ length: Math.max(0, to - from + 1) }, (_, offset) => from + offset)
    const texts = Array.from({ length: indexes.length }, () => '')
    let next = 0
    const worker = async () => {
      while (next < indexes.length) {
        const slot = next++
        texts[slot] = await page(indexes[slot]!)
      }
    }
    await Promise.all(Array.from({ length: Math.min(PAGE_FETCH_CONCURRENCY, indexes.length) }, worker))
    return texts.filter((text) => text.trim().length > 0)
  }

  const label = (first: number, last: number) => options.chapterLabel?.(first, last) ?? null

  return {
    position() {
      const index = options.currentPage()
      if (index === null) return null
      const total = options.pageCount()
      const first = Math.floor(index / perChapter) * perChapter
      return {
        index,
        chapterLabel: label(first, Math.min(total - 1, first + perChapter - 1)),
        fraction: total > 0 ? (index + 1) / total : null,
      }
    },
    bookLanguage: options.bookLanguage,
    async textSoFar() {
      const current = options.currentPage()
      if (current === null) return []
      return pages(Math.max(0, current - maxRead + 1), current)
    },
    async recentText(chars: number) {
      const current = options.currentPage()
      if (current === null) return ''
      const parts: string[] = []
      let length = 0
      for (let index = current; index >= Math.max(0, current - maxRead + 1) && length < chars; index--) {
        const text = await page(index)
        if (!text.trim()) continue
        parts.unshift(text)
        length += text.length + 1
      }
      return parts.join('\n')
    },
    async chapterSoFar() {
      const current = options.currentPage()
      if (current === null) return ''
      return (await pages(Math.floor(current / perChapter) * perChapter, current)).join('\n')
    },
    async finishedChapters() {
      const current = options.currentPage()
      if (current === null) return []
      const finished = Math.floor(current / perChapter)
      return Array.from({ length: finished }, (_, chapter) => ({
        key: `p${chapter * perChapter}`,
        label: label(chapter * perChapter, chapter * perChapter + perChapter - 1),
        ordinal: chapter + 1,
      }))
    },
    async chapterText(key: string) {
      const first = Number(key.slice(1))
      const current = options.currentPage()
      if (!Number.isInteger(first) || current === null || first + perChapter - 1 >= current) return ''
      return (await pages(first, first + perChapter - 1)).join('\n')
    },
  }
}
