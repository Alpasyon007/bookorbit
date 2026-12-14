import { beforeEach, describe, expect, it } from 'vitest'

import { createHistoryStore, MAX_BOOKS, MAX_ENTRIES_PER_BOOK, type CompanionEntry } from './history-store'

function entry(id: string, status: CompanionEntry['status'] = 'done'): CompanionEntry {
  return {
    id,
    mode: 'who',
    term: 'Anna',
    answer: 'Anna is a baker.',
    status,
    errorCode: null,
    careful: false,
    cached: false,
    chapterLabel: 'One',
    fraction: 0.2,
    createdAt: 1,
  }
}

beforeEach(() => {
  localStorage.clear()
})

describe('createHistoryStore', () => {
  it('keeps finished answers per book and per user', () => {
    const store = createHistoryStore('1')
    store.saveEntries(10, [entry('a'), entry('b', 'streaming'), entry('c', 'error'), entry('d', 'not-found')])
    expect(store.entries(10).map((e) => e.id)).toEqual(['a', 'd'])
    expect(store.entries(11)).toEqual([])
    expect(createHistoryStore('2').entries(10)).toEqual([])
  })

  it('bounds the answers kept for one book', () => {
    const store = createHistoryStore('1')
    store.saveEntries(
      10,
      Array.from({ length: MAX_ENTRIES_PER_BOOK + 10 }, (_, index) => entry(String(index))),
    )
    expect(store.entries(10)).toHaveLength(MAX_ENTRIES_PER_BOOK)
    expect(store.entries(10)[0]!.id).toBe('0')
  })

  it('forgets the least recently used books first', () => {
    const store = createHistoryStore('1')
    for (let fileId = 1; fileId <= MAX_BOOKS + 2; fileId++) store.saveEntries(fileId, [entry(`e${fileId}`)])
    expect(store.entries(1)).toEqual([])
    expect(store.entries(MAX_BOOKS + 2)).toHaveLength(1)
  })

  it('keeps chapter notes and clears a book', () => {
    const store = createHistoryStore('1')
    store.saveNote(10, 's1', { text: 'Anna arrives.', careful: false, createdAt: 1 })
    store.saveEntries(10, [entry('a')])
    expect(store.notes(10)).toEqual({ s1: { text: 'Anna arrives.', careful: false, createdAt: 1 } })
    store.clear(10)
    expect(store.notes(10)).toEqual({})
    expect(store.entries(10)).toEqual([])
  })

  it('survives unreadable storage', () => {
    localStorage.setItem('bookorbitpp:reading-companion:v1:1', '{not json')
    expect(createHistoryStore('1').entries(10)).toEqual([])
    expect(createHistoryStore('1', null).entries(10)).toEqual([])
  })
})
