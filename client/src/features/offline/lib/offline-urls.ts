/**
 * Every URL a download stores. The readers ask for the same URLs, so a stored copy is found by the
 * exact request the reader makes, by page code and by the service worker alike.
 */
export const OFFLINE_CACHE = 'bookorbit-offline-v1'

export type PageSource = 'cbz' | 'djvu'

export function bookDetailUrl(bookId: number): string {
  return `/api/v1/books/${bookId}`
}

export function bookCoverUrl(bookId: number, coverVersion: string | null | undefined): string {
  const params = new URLSearchParams({ size: 'display' })
  if (coverVersion) params.set('t', coverVersion)
  return `/api/v1/books/${bookId}/cover?${params.toString()}`
}

export function fileServeUrl(fileId: number): string {
  return `/api/v1/books/files/${fileId}/serve`
}

export function epubInfoUrl(bookId: number, fileId: number): string {
  return `/api/v1/epub/${bookId}/info?fileId=${fileId}`
}

export function epubMediaOverlayUrl(bookId: number, fileId: number): string {
  return `/api/v1/epub/${bookId}/media-overlay?fileId=${fileId}`
}

export function epubEntryPrefix(bookId: number): string {
  return `/api/v1/epub/${bookId}/file/`
}

export function comicPageCountUrl(source: PageSource, fileId: number): string {
  return `/api/v1/${source}/files/${fileId}/pages`
}

/** DjVu pages are rendered on the server at a requested size; the reader asks for 2560. */
export function comicPageUrl(source: PageSource, fileId: number, pageIndex: number): string {
  return `/api/v1/${source}/files/${fileId}/pages/${pageIndex}${source === 'djvu' ? '?size=2560' : ''}`
}

export function comicThumbnailUrl(source: PageSource, fileId: number, pageIndex: number): string {
  return `/api/v1/${source}/files/${fileId}/pages/${pageIndex}${source === 'djvu' ? '?size=1280' : ''}`
}

export function audiobookManifestUrl(bookId: number): string {
  return `/api/v1/audiobooks/${bookId}/manifest`
}

export function audiobookAssetUrl(bookId: number, assetId: string): string {
  return `/api/v1/audiobooks/${bookId}/assets/${assetId}/content`
}

export function audiobookStateUrl(bookId: number): string {
  return `/api/v1/audiobooks/${bookId}/playback-state`
}

export function audiobookBookmarksUrl(bookId: number): string {
  return `/api/v1/audiobooks/${bookId}/bookmarks`
}

export function fileProgressUrl(fileId: number): string {
  return `/api/v1/reading-progress?fileId=${fileId}`
}

/** Opening `/downloads?bookorbit-offline=1` asks the service worker for the cached app shell first. */
export const OFFLINE_LAUNCH_PARAM = 'bookorbit-offline'
