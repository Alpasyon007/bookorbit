import { describe, expect, it } from 'vitest'
import type { BookDetail, NotebookBookLabel, NotebookEntry } from '@bookorbit/types'
import { dateFromKey, dateKeyIn, formatAudioPosition, resolveNotebookTimeZone } from '../notebook-dates'
import { mergeBookLabels, notebookEntryExcerpt, notebookEntryKey, notebookReaderLocation, readableFileOf, readerLocationAt } from '../notebook-entry'
import { normalizeBookNotebookSection, normalizeNotebookView, notebookBookLocation, notebookLocation } from '../notebook-routes'
import { notebookQueryString } from '../../api/notebook.api'

const label: NotebookBookLabel = {
  id: 9,
  title: 'Dune',
  author: 'Frank Herbert',
  hasCover: true,
  coverVersion: null,
  coverAspectRatio: null,
  readFileId: 41,
  readFileFormat: 'epub',
  hasAudio: false,
}

const highlight: NotebookEntry = {
  kind: 'highlight',
  id: 3,
  bookId: 9,
  clientId: null,
  createdAt: '2024-01-01T10:00:00.000Z',
  updatedAt: '2024-01-01T10:00:00.000Z',
  text: 'Fear is the mind-killer.',
  color: '#FACC15',
  style: 'highlight',
  note: null,
  chapterTitle: null,
  cfi: 'epubcfi(/6/4)',
  positionStatus: 'exact',
  origin: 'web',
  starredAt: null,
}

describe('notebook routes', () => {
  it('falls back to the default view and section for unknown query values', () => {
    expect(normalizeNotebookView('trash')).toBe('trash')
    expect(normalizeNotebookView(['books'])).toBe('books')
    expect(normalizeNotebookView('nope')).toBe('entries')
    expect(normalizeBookNotebookSection(undefined)).toBe('all')
    expect(normalizeBookNotebookSection('journal')).toBe('journal')
  })

  it('leaves the default view and section out of the URL', () => {
    expect(notebookLocation()).toEqual({ name: 'notebook' })
    expect(notebookLocation('review')).toEqual({ name: 'notebook', query: { view: 'review' } })
    expect(notebookBookLocation(5)).toEqual({ name: 'notebook-book', params: { bookId: '5' } })
    expect(notebookBookLocation(5, 'journal')).toEqual({ name: 'notebook-book', params: { bookId: '5' }, query: { section: 'journal' } })
  })
})

describe('notebook entries', () => {
  it('keys entries by kind and id, since ids repeat across kinds', () => {
    expect(notebookEntryKey(highlight)).toBe('highlight:3')
    expect(notebookEntryKey({ kind: 'review', id: 3 })).toBe('review:3')
  })

  it('quotes the passage of a highlight and the words of everything else', () => {
    expect(notebookEntryExcerpt(highlight)).toBe('Fear is the mind-killer.')
    expect(
      notebookEntryExcerpt({ ...highlight, kind: 'bookmark', clientId: 'c', title: 'Chapter 2', note: null, positionSeconds: null, origin: 'web' }),
    ).toBe('Chapter 2')
  })

  it('opens the readable file at the entry, peeking only for highlights', () => {
    expect(notebookReaderLocation(highlight, label, { peek: true })).toEqual({
      name: 'reader',
      params: { bookId: '9', fileId: '41' },
      query: { format: 'epub', cfi: 'epubcfi(/6/4)', mode: 'peek' },
    })
    expect(
      notebookReaderLocation({ kind: 'review', id: 9, bookId: 9, clientId: null, createdAt: '', updatedAt: '', body: 'x', rating: 4 }, label, {
        peek: true,
      }),
    ).toEqual({
      name: 'reader',
      params: { bookId: '9', fileId: '41' },
      query: { format: 'epub' },
    })
    expect(notebookReaderLocation(highlight, { readFileId: null, readFileFormat: null })).toBeNull()
  })

  it('prefers the primary openable file of a book detail', () => {
    const files = [
      { id: 1, format: 'txt', role: 'primary' },
      { id: 2, format: 'EPUB', role: 'content' },
      { id: 3, format: 'pdf', role: 'primary' },
    ] as BookDetail['files']
    expect(readableFileOf({ files })).toEqual({ readFileId: 3, readFileFormat: 'pdf' })
    expect(readableFileOf({ files: files.slice(0, 2) })).toEqual({ readFileId: 2, readFileFormat: 'epub' })
    expect(readableFileOf(null)).toEqual({ readFileId: null, readFileFormat: null })
    expect(readerLocationAt(9, { readFileId: 2, readFileFormat: 'epub' }, null)).toEqual({
      name: 'reader',
      params: { bookId: '9', fileId: '2' },
      query: { format: 'epub' },
    })
  })

  it('keeps the same label map when a page brings no labels', () => {
    const current = { '9': label }
    expect(mergeBookLabels(current, {})).toBe(current)
    expect(mergeBookLabels(current, { '10': { ...label, id: 10 } })).toEqual({ '9': label, '10': { ...label, id: 10 } })
  })
})

describe('notebook dates', () => {
  it('reads the calendar day in the given zone', () => {
    const instant = new Date('2024-03-01T02:00:00.000Z')
    expect(dateKeyIn(instant, 'UTC')).toBe('2024-03-01')
    expect(dateKeyIn(instant, 'America/New_York')).toBe('2024-02-29')
  })

  it('uses the account zone when valid and the device zone otherwise', () => {
    expect(resolveNotebookTimeZone('Europe/Berlin')).toBe('Europe/Berlin')
    expect(resolveNotebookTimeZone('Not/AZone')).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
  })

  it('parses day keys as local dates and formats audio positions', () => {
    const day = dateFromKey('2024-12-14')
    expect([day.getFullYear(), day.getMonth(), day.getDate()]).toEqual([2024, 11, 14])
    expect(formatAudioPosition(65)).toBe('1:05')
    expect(formatAudioPosition(3725)).toBe('1:02:05')
  })
})

describe('notebookQueryString', () => {
  it('drops empty and false values and joins lists', () => {
    expect(notebookQueryString({ kinds: ['highlight', 'journal'], starred: false, q: '  ', bookId: 4, cursor: null, colors: [] })).toBe(
      '?kinds=highlight%2Cjournal&bookId=4',
    )
    expect(notebookQueryString({})).toBe('')
  })
})
