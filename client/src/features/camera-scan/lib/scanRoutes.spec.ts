import { describe, expect, it } from 'vitest'
import { passageReaderRoute, readRequestPrefill, requestPrefillRoute } from './scanRoutes'

describe('requestPrefillRoute', () => {
  it('opens the search tab with only the fields that have text', () => {
    expect(requestPrefillRoute({ title: ' Dune ', author: '', isbn: null })).toEqual({
      name: 'book-requests',
      query: { tab: 'search', requestTitle: 'Dune' },
    })
  })

  it('round-trips through readRequestPrefill', () => {
    const route = requestPrefillRoute({ title: 'Dune', author: 'Frank Herbert', isbn: '9780441013593' }) as { query: Record<string, string> }
    expect(readRequestPrefill(route.query)).toEqual({ title: 'Dune', author: 'Frank Herbert', isbn: '9780441013593' })
  })
})

describe('readRequestPrefill', () => {
  it('is null when no prefill key is present', () => {
    expect(readRequestPrefill({ tab: 'search', q: 'dune' })).toBeNull()
  })

  it('takes the first of repeated values', () => {
    expect(readRequestPrefill({ requestAuthor: ['Le Guin', 'other'] })).toEqual({ title: null, author: 'Le Guin', isbn: null })
  })
})

describe('passageReaderRoute', () => {
  it('carries the format and the CFI to the reader', () => {
    expect(passageReaderRoute({ bookId: 4, fileId: 9, format: 'epub' }, 'epubcfi(/6/4!/4/2,/1:0,/1:20)')).toEqual({
      name: 'reader',
      params: { bookId: 4, fileId: 9 },
      query: { format: 'epub', cfi: 'epubcfi(/6/4!/4/2,/1:0,/1:20)' },
    })
  })
})
