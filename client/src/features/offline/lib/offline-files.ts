import { offlineCache, readCachedJson } from './offline-cache'
import { nativeOfflineStore } from './offline-native'
import { findCompleteDownload, type OfflineDownloadRecord } from './offline-records'
import { offlineUserId } from './offline-user'
import { comicPageUrl, epubEntryPrefix, epubInfoUrl, fileServeUrl, type PageSource } from './offline-urls'

type ZipEntry = { filename: string; directory: boolean; getData?: (writer: unknown) => Promise<Blob> }

/** This user's finished download of the file, or null; never throws. */
export function offlineCopyOf(fileId: number): Promise<OfflineDownloadRecord | null> {
  return findCompleteDownload(fileId, offlineUserId())
}

/** The downloaded file as a `/serve` response, or null when there is no offline copy. */
export async function getOfflineFileResponse(fileId: number): Promise<Response | null> {
  if (!(await offlineCopyOf(fileId))) return null
  try {
    return (await offlineCache()?.match(fileServeUrl(fileId))) ?? null
  } catch {
    return null
  }
}

export interface OfflineEpubSource {
  /** The `/epub/:id/info` answer saved with the download. */
  info: unknown
  /** Answers the streaming loader's entry requests from the downloaded file. */
  fetchFile: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  close: () => void
}

function entryPath(input: RequestInfo | URL, prefix: string): string | null {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const url = new URL(raw, 'http://offline.invalid')
  const at = url.pathname.indexOf(prefix)
  if (at < 0) return null
  try {
    return url.pathname
      .slice(at + prefix.length)
      .split('/')
      .map((segment) => decodeURIComponent(segment))
      .join('/')
  } catch {
    return null
  }
}

/**
 * The downloaded EPUB behind the same streaming interface the reader uses online. The reader keeps
 * one book structure either way, so positions saved offline land on the same CFIs.
 */
export async function openOfflineEpub(bookId: number, fileId: number): Promise<OfflineEpubSource | null> {
  if (!(await offlineCopyOf(fileId))) return null
  const [info, response] = await Promise.all([readCachedJson<unknown>(epubInfoUrl(bookId, fileId)), offlineCache()?.match(fileServeUrl(fileId))])
  if (!info || !response) return null
  const { BlobReader, BlobWriter, ZipReader, configure } = await import('@zip.js/zip.js')
  configure({ useWebWorkers: false })
  const reader = new ZipReader(new BlobReader(await response.blob()))
  const entries = new Map<string, ZipEntry>()
  for (const entry of (await reader.getEntries()) as ZipEntry[]) {
    if (!entry.directory) entries.set(entry.filename, entry)
  }
  const prefix = epubEntryPrefix(bookId)
  return {
    info,
    fetchFile: async (input) => {
      const path = entryPath(input, prefix)
      const entry = path === null ? undefined : entries.get(path)
      if (!entry?.getData) return new Response(null, { status: 404 })
      return new Response(await (await entry.getData(new BlobWriter())).arrayBuffer(), { status: 200 })
    },
    close: () => {
      void reader.close().catch(() => {})
    },
  }
}

/**
 * Object URLs for every downloaded page of a comic or DjVu file. The blobs come from Cache Storage,
 * which keeps them on disk, so this holds handles rather than the images themselves. In the app the
 * pages' own URLs; revoking them is a no-op.
 */
export async function openOfflinePages(source: PageSource, fileId: number): Promise<{ pageCount: number; urls: string[] } | null> {
  const record = await offlineCopyOf(fileId)
  if (!record?.pageCount) return null
  const native = nativeOfflineStore()
  // The app answers the page URLs themselves from its storage, so there is nothing to copy into memory.
  if (native)
    return (await isStoredNatively(comicPageUrl(source, fileId, 0)))
      ? { pageCount: record.pageCount, urls: pageUrls(source, fileId, record.pageCount) }
      : null
  const cache = offlineCache()
  if (!cache) return null
  const urls: string[] = []
  const BATCH = 16
  try {
    for (let start = 0; start < record.pageCount; start += BATCH) {
      const indexes = Array.from({ length: Math.min(BATCH, record.pageCount - start) }, (_, offset) => start + offset)
      const blobs = await Promise.all(
        indexes.map(async (index) => {
          const response = await cache.match(comicPageUrl(source, fileId, index))
          if (!response) throw new Error('missing page')
          return response.blob()
        }),
      )
      for (const blob of blobs) urls.push(URL.createObjectURL(blob))
    }
  } catch {
    for (const url of urls) URL.revokeObjectURL(url)
    return null
  }
  return { pageCount: record.pageCount, urls }
}

function pageUrls(source: PageSource, fileId: number, pageCount: number): string[] {
  return Array.from({ length: pageCount }, (_, index) => comicPageUrl(source, fileId, index))
}

async function isStoredNatively(url: string): Promise<boolean> {
  try {
    return (await nativeOfflineStore()?.has({ url }))?.stored === true
  } catch {
    return false
  }
}

/**
 * A playable URL for a downloaded audiobook track: a disk-backed blob, so seeking reads only what
 * it needs. In the app, the track's own URL, which its storage answers with ranges. Null when the
 * track is not downloaded. The caller revokes it (a no-op for a plain URL).
 */
export async function getOfflineAssetObjectUrl(assetUrl: string): Promise<string | null> {
  if (nativeOfflineStore()) return (await isStoredNatively(assetUrl)) ? assetUrl : null
  try {
    const response = await offlineCache()?.match(assetUrl)
    return response ? URL.createObjectURL(await response.blob()) : null
  } catch {
    return null
  }
}
