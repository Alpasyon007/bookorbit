import { describe, expect, it, vi } from 'vitest'

import { BoundedCache, emptyRecordStore, mergeRecord, pullRecords, type RecordPage, type SyncedRecord } from './record-sync'

const record = (id: string, second: number, deleted = false): SyncedRecord => ({
  id,
  updatedAt: `2026-01-01T00:00:${String(second).padStart(2, '0')}.000Z`,
  deleted,
})

describe('record sync', () => {
  it('keeps the later write and drops tombstones', () => {
    const store = emptyRecordStore<SyncedRecord>()
    mergeRecord(store, record('a', 5))
    mergeRecord(store, record('a', 3, true))
    expect(store.records.has('a')).toBe(true)
    mergeRecord(store, record('a', 6, true))
    expect(store.records.has('a')).toBe(false)
  })

  it('reads pages on from the cursor until there are no more, within a bound', async () => {
    const store = emptyRecordStore<SyncedRecord>()
    const pages: Record<string, RecordPage<SyncedRecord>> = {
      '': { records: [record('a', 1)], cursor: '1', hasMore: true },
      '1': { records: [record('b', 2)], cursor: '2', hasMore: false },
    }
    const fetchPage = vi.fn<(since: string) => Promise<RecordPage<SyncedRecord>>>((since) => Promise.resolve(pages[since]!))
    await pullRecords(store, fetchPage, 10)
    expect(fetchPage.mock.calls.map(([since]) => since)).toEqual(['', '1'])
    expect([...store.records.keys()]).toEqual(['a', 'b'])
    expect(store.cursor).toBe('2')

    const endless = vi.fn<(since: string) => Promise<RecordPage<SyncedRecord>>>((since) =>
      Promise.resolve({ records: [], cursor: `${since}x`, hasMore: true }),
    )
    await pullRecords(emptyRecordStore(), endless, 3)
    expect(endless).toHaveBeenCalledTimes(3)
  })

  it('keeps the entries used last', () => {
    const cache = new BoundedCache<number, string>(2)
    cache.set(1, 'one')
    cache.set(2, 'two')
    cache.get(1)
    cache.set(3, 'three')
    expect(cache.get(2)).toBeUndefined()
    expect(cache.get(1)).toBe('one')
    expect(cache.size).toBe(2)
  })
})
