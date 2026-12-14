import { onScopeDispose, ref, shallowRef } from 'vue'
import type { BookDetail, ComicPageCountResponse } from '@bookorbit/types'
import { api } from '@/lib/api'
import { readCachedJson } from '@/features/offline/lib/offline-cache'
import { openOfflinePages } from '@/features/offline/lib/offline-files'
import { bookDetailUrl, comicPageUrl, comicThumbnailUrl } from '@/features/offline/lib/offline-urls'

/** The series a book is read as part of: its first membership, matching how the book pages order them. */
function primarySeriesId(book: BookDetail | null): number | null {
  const memberships = book?.seriesMemberships ?? []
  const primary = [...memberships].sort((a, b) => a.displayOrder - b.displayOrder)[0]
  return primary?.seriesId ?? book?.seriesId ?? null
}

export function useCbz(fileId: number, bookId: number, source: 'cbz' | 'djvu' = 'cbz') {
  const pageCount = ref(0)
  const bookTitle = ref('')
  const seriesId = ref<number | null>(null)
  const loading = ref(true)
  const error = ref<string | null>(null)
  // Pages of a downloaded file, as object URLs into the device's copy.
  const localPages = shallowRef<string[] | null>(null)

  let controller: AbortController | null = null
  let disposed = false

  function releaseLocalPages() {
    for (const url of localPages.value ?? []) URL.revokeObjectURL(url)
    localPages.value = null
  }

  onScopeDispose(() => {
    disposed = true
    controller?.abort()
    releaseLocalPages()
  })

  function pageUrl(n: number): string {
    return localPages.value?.[n] ?? comicPageUrl(source, fileId, n)
  }

  // DjVu pages are rendered on the server, so a thumbnail asks for its smallest render.
  function thumbnailUrl(n: number): string {
    return localPages.value?.[n] ?? comicThumbnailUrl(source, fileId, n)
  }

  function applyBook(book: BookDetail | null) {
    bookTitle.value = book?.title || book?.files?.find((file) => file.id === fileId)?.filename?.replace(/\.[^.]+$/, '') || ''
    seriesId.value = primarySeriesId(book)
  }

  /** Opens a downloaded copy without asking the server anything. False when there is none. */
  async function loadLocal(request: AbortController): Promise<boolean> {
    if (!localPages.value) {
      const local = await openOfflinePages(source, fileId).catch(() => null)
      if (!local) return false
      if (disposed || controller !== request) {
        for (const url of local.urls) URL.revokeObjectURL(url)
        return true
      }
      localPages.value = local.urls
    }
    const book = await readCachedJson<BookDetail>(bookDetailUrl(bookId))
    if (disposed || controller !== request) return true
    pageCount.value = localPages.value!.length
    applyBook(book)
    return true
  }

  async function load(): Promise<void> {
    controller?.abort()
    const request = new AbortController()
    controller = request
    loading.value = true
    error.value = null
    try {
      if ((await loadLocal(request)) || disposed || controller !== request) return
      // The book detail only supplies the title and series; the pages open without it.
      const [pagesRes, bookRes] = await Promise.all([
        api(`/api/v1/${source}/files/${fileId}/pages`, { signal: request.signal }),
        api(`/api/v1/books/${bookId}`, { signal: request.signal }).catch(() => null),
      ])
      if (!pagesRes.ok) throw new Error('Reader request failed')
      const [pagesData, bookData] = await Promise.all([
        pagesRes.json() as Promise<ComicPageCountResponse>,
        bookRes?.ok ? (bookRes.json() as Promise<BookDetail>).catch(() => null) : Promise.resolve(null),
      ])
      if (!Number.isInteger(pagesData.pageCount) || pagesData.pageCount < 1) throw new Error('Invalid page count')
      if (disposed || controller !== request) return
      pageCount.value = pagesData.pageCount
      applyBook(bookData)
    } catch {
      if (!disposed && controller === request && !request.signal.aborted) error.value = 'reader.pageImages.loadFailed'
    } finally {
      if (!disposed && controller === request) loading.value = false
    }
  }

  return { pageCount, bookTitle, seriesId, loading, error, pageUrl, thumbnailUrl, load }
}
