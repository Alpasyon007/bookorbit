import { nativePlugin } from './platform'

/**
 * The Android app's download service. It fetches every item of a download plan into app-private
 * storage in a foreground service, so transfers carry on in the background, survive the app being
 * closed, resume after interruptions and wait for the server instead of failing. The native API
 * proxy then answers the reader's ordinary `/api/...` requests for those URLs from disk.
 */
export const NATIVE_OFFLINE_PLUGIN = 'BookOrbitOffline'

export type NativeOfflineKind = 'ebook' | 'pdf' | 'comic' | 'audiobook'

export type NativeJobState = 'queued' | 'running' | 'waiting' | 'paused' | 'complete' | 'failed' | 'cancelled'

export type NativeJobFailure = 'storage' | 'network' | 'server' | 'auth' | 'unsupported'

export interface NativeDownloadItem {
  /** Same-origin path and query exactly as the reader requests it, e.g. `/api/v1/books/12/cover?size=display`. */
  url: string
  type: 'json' | 'binary'
  expectedBytes: number | null
  /** A failure skips the item instead of failing the job. */
  optional: boolean
  /** JSON fetched while planning; stored as is without a request. */
  prefetched?: string
}

export interface NativeDownloadJob {
  /** `<bookId>:<fileId>`, the client's download id. */
  id: string
  bookId: number
  kind: NativeOfflineKind
  title: string
  items: NativeDownloadItem[]
}

export interface NativeJobStatus {
  id: string
  bookId: number
  kind: NativeOfflineKind
  state: NativeJobState
  failure: NativeJobFailure | null
  bytesDone: number
  /** Sum of known item sizes; null while any required binary size is unknown. */
  bytesTotal: number | null
  itemsDone: number
  itemsTotal: number
  /** Bytes on disk for this job. */
  storedBytes: number
  /** The server instance the files came from. */
  instanceId: string | null
}

export interface NativeStorageSummary {
  /** Bytes used by all stored downloads of the current server. */
  usedBytes: number
  /** Free bytes on the app's storage volume. */
  freeBytes: number
  /** Bytes by kind, so reading and listening files can be shown apart. */
  byKind: Record<NativeOfflineKind, number>
}

export interface NativeOfflinePlugin {
  /** Adds or replaces a job; items already on disk with the same URL are kept, not fetched again. */
  enqueue(options: { job: NativeDownloadJob }): Promise<NativeJobStatus>
  cancel(options: { id: string }): Promise<void>
  cancelAll(): Promise<void>
  /** Retries a failed or cancelled job from where it stopped. */
  resume(options: { id: string }): Promise<NativeJobStatus>
  /** Deletes the job and every file it stored. */
  remove(options: { id: string }): Promise<void>
  /** Every job of the current server, newest first. */
  list(): Promise<{ jobs: NativeJobStatus[] }>
  storage(): Promise<NativeStorageSummary>
  /** True when this exact URL is stored. */
  has(options: { url: string }): Promise<{ stored: boolean }>
  /** Writes a JSON snapshot for a URL (e.g. a fresher reading position) and links it to a job. */
  putJson(options: { id: string; url: string; body: string }): Promise<void>
  addListener(event: 'progress', listener: (status: NativeJobStatus) => void): Promise<{ remove(): Promise<void> }>
}

export function nativeOffline(): NativeOfflinePlugin | undefined {
  return nativePlugin<NativeOfflinePlugin>(NATIVE_OFFLINE_PLUGIN)
}
