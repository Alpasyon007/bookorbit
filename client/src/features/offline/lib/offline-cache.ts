import { api } from '@/lib/api'
import type { NativeOfflinePlugin } from '@/features/native/offline-plugin'
import { nativeOfflineStore } from './offline-native'
import { downloadIdsHolding } from './offline-records'
import { OFFLINE_CACHE } from './offline-urls'

/** The bytes of downloaded books, keyed by the URL the reader requests them from. */
export interface OfflineCacheStore {
  match(url: string): Promise<Response | undefined>
  put(url: string, response: Response): Promise<void>
  delete(url: string): Promise<boolean>
}

export type OfflineSupport = 'ok' | 'insecure' | 'unsupported'

/**
 * Cache Storage, IndexedDB and service workers all need a secure origin; a plain `http://` LAN address
 * has none. The Android app keeps downloads in its own storage, so any server address works there.
 */
export function offlineSupport(): OfflineSupport {
  if (typeof window === 'undefined') return 'unsupported'
  if (nativeOfflineStore()) return 'ok'
  if (window.isSecureContext === false) return 'insecure'
  if (typeof caches === 'undefined' || typeof indexedDB === 'undefined') return 'unsupported'
  return 'ok'
}

function createCacheStorageStore(): OfflineCacheStore {
  const open = () => caches.open(OFFLINE_CACHE)
  return {
    match: async (url) => (await open()).match(url, { ignoreVary: true }),
    put: async (url, response) => (await open()).put(url, response),
    delete: async (url) => (await open()).delete(url, { ignoreVary: true }),
  }
}

/** Keeps whole bodies in memory: only for tests. */
export function createMemoryCache(): OfflineCacheStore & { keys(): string[] } {
  const entries = new Map<string, { body: ArrayBuffer; init: ResponseInit }>()
  return {
    keys: () => [...entries.keys()],
    match: async (url) => {
      const entry = entries.get(url)
      return entry ? new Response(entry.body.slice(0), entry.init) : undefined
    },
    put: async (url, response) => {
      const body = await response.arrayBuffer()
      entries.set(url, { body, init: { status: response.status, headers: Object.fromEntries(response.headers.entries()) } })
    },
    delete: async (url) => entries.delete(url),
  }
}

/**
 * The app's stored files, reached through the same `/api` URLs: its proxy answers a stored URL from
 * disk. A JSON snapshot is linked to the downloads that hold its URL; files are only removed with
 * their download.
 */
export function createNativeProxyStore(plugin: NativeOfflinePlugin): OfflineCacheStore {
  return {
    match: async (url) => {
      if (!(await plugin.has({ url })).stored) return undefined
      const response = await api(url)
      return response.ok ? response : undefined
    },
    put: async (url, response) => {
      const body = await response.text()
      const ids = await downloadIdsHolding(url)
      await Promise.all(ids.map((id) => plugin.putJson({ id, url, body })))
    },
    delete: async () => false,
  }
}

let override: OfflineCacheStore | null | undefined

export function offlineCache(): OfflineCacheStore | null {
  if (override !== undefined) return override
  const plugin = nativeOfflineStore()
  if (plugin) return createNativeProxyStore(plugin)
  return typeof caches === 'undefined' ? null : createCacheStorageStore()
}

/** For tests only. `undefined` goes back to Cache Storage. */
export function setOfflineCacheForTests(store: OfflineCacheStore | null | undefined): void {
  override = store
}

export async function readCachedJson<T>(url: string): Promise<T | null> {
  try {
    const response = await offlineCache()?.match(url)
    return response ? ((await response.json()) as T) : null
  } catch {
    return null
  }
}

export async function writeCachedJson(url: string, data: unknown): Promise<void> {
  await offlineCache()?.put(
    url,
    new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json', 'X-BookOrbit-Offline': '1' } }),
  )
}

export function isQuotaError(error: unknown): boolean {
  if (!(error instanceof Error) && !(typeof DOMException !== 'undefined' && error instanceof DOMException)) return false
  const { name } = error as { name: string }
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED'
}

export interface StorageEstimateSummary {
  usage: number
  quota: number
}

export async function storageEstimate(): Promise<StorageEstimateSummary | null> {
  try {
    const estimate = await navigator.storage?.estimate?.()
    if (!estimate || typeof estimate.quota !== 'number') return null
    return { usage: estimate.usage ?? 0, quota: estimate.quota }
  } catch {
    return null
  }
}

/** Asks the browser not to evict downloads under storage pressure. Null where it cannot be asked. */
export async function requestPersistence(): Promise<boolean | null> {
  try {
    if (typeof navigator.storage?.persist !== 'function') return null
    if ((await navigator.storage.persisted?.()) === true) return true
    return await navigator.storage.persist()
  } catch {
    return null
  }
}

export async function isPersisted(): Promise<boolean | null> {
  try {
    return typeof navigator.storage?.persisted === 'function' ? await navigator.storage.persisted() : null
  } catch {
    return null
  }
}
