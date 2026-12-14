import { FORMAT_TO_GROUP, type AudiobookManifest, type BookDetail, type ComicPageCountResponse } from '@bookorbit/types'
import { isQuotaError, type OfflineCacheStore } from './offline-cache'
import { isNetworkFailure } from './offline-network'
import type { OfflineFailure, OfflineKind } from './offline-records'
import {
  audiobookAssetUrl,
  audiobookBookmarksUrl,
  audiobookManifestUrl,
  audiobookStateUrl,
  bookCoverUrl,
  bookDetailUrl,
  comicPageCountUrl,
  comicPageUrl,
  epubInfoUrl,
  epubMediaOverlayUrl,
  fileProgressUrl,
  fileServeUrl,
  type PageSource,
} from './offline-urls'

export type Sender = (path: string, init?: RequestInit) => Promise<Response>

export interface DownloadItem {
  url: string
  type: 'json' | 'binary'
  expectedBytes: number | null
  /** Metadata a reader copes without (a cover, a saved position): a failure skips it. */
  optional: boolean
  /** JSON already fetched while planning. */
  prefetched?: string
}

export interface DownloadPlan {
  bookId: number
  fileId: number
  format: string
  kind: OfflineKind
  title: string
  authors: string[]
  seriesName: string | null
  coverUrl: string | null
  pageSource: PageSource | null
  pageCount: number | null
  bytesTotal: number | null
  items: DownloadItem[]
}

export class DownloadFailure extends Error {
  constructor(readonly reason: OfflineFailure | 'cancelled') {
    super(reason)
    this.name = 'DownloadFailure'
  }
}

/** Which reader a format opens in, or null for one that cannot be read offline. */
export function offlineKindOf(format: string | null | undefined): OfflineKind | null {
  const normalized = format?.toLowerCase()
  if (!normalized) return null
  if (normalized === 'djvu') return 'comic'
  const group = FORMAT_TO_GROUP[normalized]
  if (group === 'audio') return 'audiobook'
  if (group === 'pdf') return 'pdf'
  if (group === 'cbx') return 'comic'
  if (group === 'epub' && normalized !== 'txt') return 'ebook'
  return null
}

function toFailure(error: unknown, signal?: AbortSignal): DownloadFailure {
  if (error instanceof DownloadFailure) return error
  if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) return new DownloadFailure('cancelled')
  if (isQuotaError(error)) return new DownloadFailure('quota')
  if (isNetworkFailure(error)) return new DownloadFailure('network')
  return new DownloadFailure('server')
}

async function fetchJsonText(send: Sender, url: string, signal?: AbortSignal): Promise<string> {
  let response: Response
  try {
    response = await send(url, { signal })
  } catch (error) {
    throw toFailure(error, signal)
  }
  if (!response.ok) throw new DownloadFailure('server')
  return response.text()
}

function jsonItem(url: string, optional = false, prefetched?: string): DownloadItem {
  return { url, type: 'json', expectedBytes: null, optional, ...(prefetched === undefined ? {} : { prefetched }) }
}

function binaryItem(url: string, expectedBytes: number | null, optional = false): DownloadItem {
  return { url, type: 'binary', expectedBytes, optional }
}

/**
 * Works out what a download of one file needs: the file or its pages or tracks, plus the metadata
 * the reader and the Downloads page read while offline. Asks the server for that metadata now.
 */
export async function planDownload(send: Sender, bookId: number, fileId: number, signal?: AbortSignal): Promise<DownloadPlan> {
  const detailText = await fetchJsonText(send, bookDetailUrl(bookId), signal)
  const book = JSON.parse(detailText) as BookDetail
  const file = book.files.find((candidate) => candidate.id === fileId)
  const kind = offlineKindOf(file?.format)
  if (!file || !kind) throw new DownloadFailure('unsupported')
  const format = file.format!.toLowerCase()

  const coverUrl = book.coverSource ? bookCoverUrl(bookId, book.coverVersion) : null
  const items: DownloadItem[] = [jsonItem(bookDetailUrl(bookId), false, detailText)]
  if (coverUrl) items.push(binaryItem(coverUrl, null, true))

  const plan: DownloadPlan = {
    bookId,
    fileId,
    format,
    kind,
    title: book.title?.trim() || file.filename || `#${bookId}`,
    authors: book.authors.map((author) => author.name),
    seriesName: book.seriesName,
    coverUrl,
    pageSource: null,
    pageCount: null,
    bytesTotal: file.sizeBytes,
    items,
  }

  if (kind === 'audiobook') return planAudiobook(send, plan, signal)

  items.push(jsonItem(fileProgressUrl(fileId), true))
  if (kind === 'comic') {
    const source: PageSource = format === 'djvu' ? 'djvu' : 'cbz'
    const countText = await fetchJsonText(send, comicPageCountUrl(source, fileId), signal)
    const { pageCount } = JSON.parse(countText) as ComicPageCountResponse
    if (!Number.isInteger(pageCount) || pageCount < 1) throw new DownloadFailure('server')
    items.push(jsonItem(comicPageCountUrl(source, fileId), false, countText))
    for (let index = 0; index < pageCount; index += 1) items.push(binaryItem(comicPageUrl(source, fileId, index), null))
    return { ...plan, pageSource: source, pageCount, bytesTotal: null }
  }

  if (format === 'epub') {
    items.push(jsonItem(epubInfoUrl(bookId, fileId)))
    if (file.mediaOverlay) items.push(jsonItem(epubMediaOverlayUrl(bookId, fileId), true))
  }
  items.push(binaryItem(fileServeUrl(fileId), file.sizeBytes))
  return plan
}

async function planAudiobook(send: Sender, plan: DownloadPlan, signal?: AbortSignal): Promise<DownloadPlan> {
  const manifestText = await fetchJsonText(send, audiobookManifestUrl(plan.bookId), signal)
  const manifest = JSON.parse(manifestText) as AudiobookManifest
  const assets = [...manifest.assets].sort((a, b) => a.sequence - b.sequence)
  const first = assets[0]
  if (!first) throw new DownloadFailure('unsupported')
  const items = [
    ...plan.items,
    jsonItem(audiobookManifestUrl(plan.bookId), false, manifestText),
    jsonItem(audiobookStateUrl(plan.bookId), true),
    jsonItem(audiobookBookmarksUrl(plan.bookId), true),
    ...assets.map((asset) => binaryItem(audiobookAssetUrl(plan.bookId, asset.assetId), asset.sizeBytes)),
  ]
  const sizes = assets.map((asset) => asset.sizeBytes)
  return {
    ...plan,
    fileId: first.fileId,
    format: first.format.toLowerCase(),
    bytesTotal: sizes.every((size) => typeof size === 'number') ? sizes.reduce<number>((sum, size) => sum + (size ?? 0), 0) : null,
    items,
  }
}

export interface RunDeps {
  send: Sender
  cache: OfflineCacheStore
  signal: AbortSignal
  onProgress: (step: { bytes: number; items: number }) => void
  concurrency?: number
}

function countingBody(body: ReadableStream<Uint8Array>, onBytes: (count: number) => void): ReadableStream<Uint8Array> {
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        onBytes(chunk.byteLength)
        controller.enqueue(chunk)
      },
    }),
  )
}

async function storeItem(item: DownloadItem, deps: RunDeps): Promise<boolean> {
  const { send, cache, signal, onProgress } = deps
  if (item.type === 'binary') {
    const existing = await cache.match(item.url)
    if (existing) {
      // Left by an interrupted run: resuming only fetches what is missing.
      onProgress({ bytes: (await existing.blob()).size, items: 1 })
      return true
    }
  }
  const response = item.prefetched === undefined ? await send(item.url, { signal }) : null
  if (response && !response.ok) {
    if (item.optional) {
      onProgress({ bytes: 0, items: 1 })
      return false
    }
    throw new DownloadFailure(response.status === 507 ? 'quota' : 'server')
  }
  if (item.type === 'json') {
    const text = item.prefetched ?? (await response!.text())
    await cache.put(item.url, new Response(text, { status: 200, headers: { 'Content-Type': 'application/json', 'X-BookOrbit-Offline': '1' } }))
    onProgress({ bytes: 0, items: 1 })
    return true
  }
  const headers = {
    'Content-Type': response!.headers.get('Content-Type') ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'X-BookOrbit-Offline': '1',
  }
  const body = response!.body ? countingBody(response!.body, (bytes) => onProgress({ bytes, items: 0 })) : await response!.blob()
  // Streamed straight to disk, so a long audiobook track never sits in memory whole.
  await cache.put(item.url, new Response(body, { status: 200, headers }))
  if (!response!.body) onProgress({ bytes: (body as Blob).size, items: 0 })
  onProgress({ bytes: 0, items: 1 })
  return true
}

/** Stores every item, a few at a time. Resolves to the URLs written; throws a `DownloadFailure`. */
export async function runDownload(items: DownloadItem[], deps: RunDeps): Promise<string[]> {
  const stored: string[] = []
  let next = 0
  let failure: DownloadFailure | null = null
  const worker = async () => {
    while (failure === null && next < items.length) {
      const item = items[next++]!
      try {
        if (deps.signal.aborted) throw new DownloadFailure('cancelled')
        if (await storeItem(item, deps)) stored.push(item.url)
      } catch (error) {
        failure ??= toFailure(error, deps.signal)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, deps.concurrency ?? 3) }, worker))
  if (failure) throw failure
  return stored
}
