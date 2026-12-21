import { api } from '@/lib/api'
import type { NativeOfflinePlugin } from '@/features/native/offline-plugin'
import { nativeOfflineStore } from './offline-native'
import { downloadIdsHolding } from './offline-records'

/** The bytes of downloaded books, keyed by the URL the reader requests them from. */
export interface OfflineCacheStore {
  match(url: string): Promise<Response | undefined>
  put(url: string, response: Response): Promise<void>
  delete(url: string): Promise<boolean>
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

/** The downloads of the Android app, or null in a browser, which keeps none. */
export function offlineCache(): OfflineCacheStore | null {
  if (override !== undefined) return override
  const plugin = nativeOfflineStore()
  return plugin ? createNativeProxyStore(plugin) : null
}

/** For tests only. `undefined` goes back to the app's store. */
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
  await offlineCache()?.put(url, new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}
