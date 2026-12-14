import { describe, expect, it } from 'vitest'
import { continueFromDownloads, matchesDownloadQuery, sortDownloads } from '../lib/offline-display'
import type { OfflineDownloadRecord } from '../lib/offline-records'

function record(id: string, overrides: Partial<OfflineDownloadRecord> = {}): OfflineDownloadRecord {
  return {
    id,
    userId: 7,
    bookId: 1,
    fileId: 1,
    format: 'epub',
    kind: 'ebook',
    title: id,
    authors: [],
    seriesName: null,
    coverUrl: null,
    pageSource: null,
    pageCount: null,
    urls: [],
    bytesDone: 0,
    bytesTotal: null,
    itemsDone: 0,
    itemsTotal: 0,
    status: 'complete',
    failure: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: null,
    ...overrides,
  }
}

describe('download lists', () => {
  it('finds downloads by any word of the title, an author or the series, ignoring accents and case', () => {
    const book = record('a', { title: 'Les Misérables', authors: ['Victor Hugo'], seriesName: 'Classics' })

    expect(matchesDownloadQuery(book, 'miserables hugo')).toBe(true)
    expect(matchesDownloadQuery(book, 'CLASSICS')).toBe(true)
    expect(matchesDownloadQuery(book, 'hugo dune')).toBe(false)
    expect(matchesDownloadQuery(book, '  ')).toBe(true)
  })

  it('sorts by reading progress: started first, unopened next, finished last', () => {
    const list = [record('unopened'), record('finished', { progress: 100 }), record('little', { progress: 5 }), record('most', { progress: 80 })]

    expect(sortDownloads(list, 'progress').map((entry) => entry.id)).toEqual(['most', 'little', 'unopened', 'finished'])
  })

  it('sorts by size and by title', () => {
    const list = [record('b', { title: 'Book 10', bytesDone: 5 }), record('a', { title: 'Book 2', bytesDone: 50 })]

    expect(sortDownloads(list, 'size').map((entry) => entry.id)).toEqual(['a', 'b'])
    expect(sortDownloads(list, 'title').map((entry) => entry.id)).toEqual(['a', 'b'])
  })

  it('continues the books being read, most recently opened first', () => {
    const list = [
      record('old', { progress: 40, lastReadAt: '2026-01-02T00:00:00.000Z' }),
      record('new', { progress: 10, lastReadAt: '2026-03-01T00:00:00.000Z' }),
      record('done', { progress: 100, lastReadAt: '2026-04-01T00:00:00.000Z' }),
      record('untouched'),
      record('arriving', { status: 'downloading', progress: 30 }),
    ]

    expect(continueFromDownloads(list).map((entry) => entry.id)).toEqual(['new', 'old'])
  })
})
