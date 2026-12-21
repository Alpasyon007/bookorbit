/**
 * The offline index: what is downloaded, the writes waiting for a connection, and small snapshots
 * (last known positions, bookmark lists). File bytes live in the app's own storage, not here.
 */
export type OfflineStoreName = 'downloads' | 'queue' | 'snapshots'

export interface OfflineBackend {
  get<T>(store: OfflineStoreName, key: IDBValidKey): Promise<T | undefined>
  getAll<T>(store: OfflineStoreName): Promise<T[]>
  /** `queue` assigns its own key; `snapshots` needs one; `downloads` reads it from `id`. */
  put<T>(store: OfflineStoreName, value: T, key?: IDBValidKey): Promise<IDBValidKey>
  delete(store: OfflineStoreName, key: IDBValidKey): Promise<void>
}

const DB_NAME = 'bookorbit-offline'
const DB_VERSION = 1

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('downloads')) db.createObjectStore('downloads', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('queue')) db.createObjectStore('queue', { keyPath: 'seq', autoIncrement: true })
      if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots')
    }
    request.onsuccess = () => {
      const db = request.result
      // Another tab upgrading the schema must not wait on this one forever.
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'))
    request.onblocked = () => reject(new Error('IndexedDB open blocked'))
  })
}

function createIdbBackend(): OfflineBackend {
  let dbPromise: Promise<IDBDatabase> | null = null
  const database = () => {
    dbPromise ??= openDatabase().catch((error: unknown) => {
      dbPromise = null
      throw error
    })
    return dbPromise
  }
  async function run<T>(store: OfflineStoreName, mode: IDBTransactionMode, action: (objectStore: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await database()
    return promisify(action(db.transaction(store, mode).objectStore(store)))
  }
  return {
    get: (store, key) => run(store, 'readonly', (s) => s.get(key)),
    getAll: (store) => run(store, 'readonly', (s) => s.getAll()),
    put: (store, value, key) => run(store, 'readwrite', (s) => (key === undefined ? s.put(value) : s.put(value, key))),
    delete: async (store, key) => {
      await run(store, 'readwrite', (s) => s.delete(key))
    },
  }
}

/** Used where IndexedDB is missing (tests, locked-down browsers): works for the page's lifetime only. */
export function createMemoryBackend(): OfflineBackend {
  const stores: Record<OfflineStoreName, Map<IDBValidKey, unknown>> = {
    downloads: new Map(),
    queue: new Map(),
    snapshots: new Map(),
  }
  let nextSeq = 1
  const clone = <T>(value: T): T => structuredClone(value)
  return {
    get: async <T>(store: OfflineStoreName, key: IDBValidKey) => clone(stores[store].get(key) as T | undefined),
    getAll: async <T>(store: OfflineStoreName) => [...stores[store].values()].map((value) => clone(value as T)),
    put: async (store, value, key) => {
      let resolvedKey: IDBValidKey
      if (store === 'queue') {
        const record = value as { seq?: number }
        resolvedKey = record.seq ?? nextSeq++
        stores.queue.set(resolvedKey, clone({ ...record, seq: resolvedKey }))
        return resolvedKey
      }
      resolvedKey = store === 'downloads' ? (value as { id: string }).id : key!
      stores[store].set(resolvedKey, clone(value))
      return resolvedKey
    },
    delete: async (store, key) => {
      stores[store].delete(key)
    },
  }
}

let backend: OfflineBackend | null = null

export function offlineDb(): OfflineBackend {
  backend ??= typeof indexedDB === 'undefined' ? createMemoryBackend() : createIdbBackend()
  return backend
}

/** Swaps the backend; for tests only. `null` goes back to choosing one on first use. */
export function setOfflineBackendForTests(next: OfflineBackend | null): void {
  backend = next
}
