/** A record synced by `since` cursor pages, as story guide fixes and story edits are. */
export interface SyncedRecord {
  id: string
  updatedAt: string
  deleted: boolean
}

export interface RecordPage<T> {
  records: T[]
  cursor: string
  hasMore: boolean
}

/** What a client holds of one synced list: the live records and where to read on from. */
export interface RecordStore<T extends SyncedRecord> {
  cursor: string
  records: Map<string, T>
}

export function emptyRecordStore<T extends SyncedRecord>(): RecordStore<T> {
  return { cursor: '', records: new Map() }
}

/** The later `updatedAt` wins, as on the server; a tombstone drops the record. */
export function mergeRecord<T extends SyncedRecord>(store: RecordStore<T>, record: T): void {
  const held = store.records.get(record.id)
  if (held && Date.parse(held.updatedAt) > Date.parse(record.updatedAt)) return
  if (record.deleted) store.records.delete(record.id)
  else store.records.set(record.id, record)
}

/**
 * Reads every page after the store's cursor into it. `maxPages` bounds a list that keeps growing
 * while it is read; what is left is read on the next pull.
 */
export async function pullRecords<T extends SyncedRecord>(
  store: RecordStore<T>,
  fetchPage: (since: string) => Promise<RecordPage<T>>,
  maxPages: number,
): Promise<void> {
  for (let page = 0; page < maxPages; page++) {
    const next = await fetchPage(store.cursor)
    for (const record of next.records) mergeRecord(store, record)
    store.cursor = next.cursor
    if (!next.hasMore) return
  }
}

/** A map that keeps its most recently used `max` entries. */
export class BoundedCache<K, V> {
  private readonly entries = new Map<K, V>()

  constructor(private readonly max: number) {}

  get(key: K): V | undefined {
    const value = this.entries.get(key)
    if (value === undefined) return undefined
    this.entries.delete(key)
    this.entries.set(key, value)
    return value
  }

  set(key: K, value: V): void {
    this.entries.delete(key)
    this.entries.set(key, value)
    while (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value as K)
  }

  delete(key: K): void {
    this.entries.delete(key)
  }

  clear(): void {
    this.entries.clear()
  }

  get size(): number {
    return this.entries.size
  }
}
