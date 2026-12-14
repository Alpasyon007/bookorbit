import { defineComponent, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookCard } from '@bookorbit/types'
import { upNextItemFromCard, useUpNextSearch } from '../useUpNextSearch'

const apiMock = vi.hoisted(() => vi.fn<(url: string, init?: RequestInit) => Promise<unknown>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))

function card(overrides: Partial<BookCard> = {}): BookCard {
  return {
    id: 5,
    status: 'present',
    coverAspectRatio: 'square',
    title: 'Echoes',
    authors: ['Ada Vance'],
    seriesName: null,
    seriesIndex: null,
    files: [
      { id: 50, format: 'epub', role: 'primary', sizeBytes: 10 },
      { id: 51, format: 'M4B', role: 'content', sizeBytes: 20 },
    ],
    publishedDate: null,
    publishedYear: null,
    language: null,
    genres: [],
    rating: null,
    readingProgress: null,
    readStatus: null,
    addedAt: '2026-09-01T00:00:00.000Z',
    updatedAt: null,
    coverVersion: 'v1',
    metadataScore: null,
    hasCover: true,
    hasMetadataLocks: false,
    lockedFields: [],
    subtitle: null,
    publisher: null,
    pageCount: null,
    isbn13: null,
    narrators: [],
    tags: [],
    customMetadata: [],
    ...overrides,
  } as BookCard
}

function host() {
  let search: ReturnType<typeof useUpNextSearch> | null = null
  const wrapper = mount(
    defineComponent({
      setup() {
        search = useUpNextSearch()
        return () => null
      },
    }),
  )
  return { wrapper, search: search! }
}

describe('upNextItemFromCard', () => {
  it('opens the first audio file', () => {
    expect(upNextItemFromCard(card())).toEqual({ bookId: 5, fileId: 51, title: 'Echoes', authors: ['Ada Vance'], coverVersion: 'v1' })
  })

  it('skips books without audio and drops the cover version without a cover', () => {
    expect(upNextItemFromCard(card({ files: [{ id: 50, format: 'epub', role: 'primary', sizeBytes: 1 }] }))).toBeNull()
    expect(upNextItemFromCard(card({ hasCover: false }))?.coverVersion).toBeNull()
  })
})

describe('useUpNextSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    apiMock.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('searches audiobooks after typing settles', async () => {
    apiMock.mockResolvedValue({ ok: true, json: async () => ({ items: [card(), card({ id: 6, files: [] })], total: 2, page: 1, size: 8 }) })
    const { wrapper, search } = host()

    search.query.value = 'ec'
    await nextTick()
    search.query.value = 'echo'
    await nextTick()
    expect(search.loading.value).toBe(true)
    await vi.advanceTimersByTimeAsync(300)

    expect(apiMock).toHaveBeenCalledOnce()
    const [url, init] = apiMock.mock.calls[0]!
    expect(url).toBe('/api/v1/books/query')
    const body = JSON.parse(String(init?.body))
    expect(body.q).toBe('echo')
    expect(body.filter.rules[0]).toMatchObject({ field: 'format', operator: 'includesAny' })
    expect(body.filter.rules[0].value).toContain('m4b')
    expect(search.results.value.map((item) => item.bookId)).toEqual([5])
    expect(search.loading.value).toBe(false)
    wrapper.unmount()
  })

  it('does not search for a single character', async () => {
    const { wrapper, search } = host()
    search.query.value = 'e'
    await nextTick()
    await vi.advanceTimersByTimeAsync(500)
    expect(apiMock).not.toHaveBeenCalled()
    expect(search.loading.value).toBe(false)
    wrapper.unmount()
  })

  it('reports a failed search', async () => {
    apiMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })
    const { wrapper, search } = host()
    search.query.value = 'echo'
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)
    expect(search.failed.value).toBe(true)
    expect(search.results.value).toEqual([])
    wrapper.unmount()
  })
})
