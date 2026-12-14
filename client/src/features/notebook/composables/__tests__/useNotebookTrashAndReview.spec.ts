import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ANNOTATION_PURGE_PENDING_DEVICE_SYNC, type BookJournalEntry, type NotebookHighlightEntry, type NotebookJournalItem } from '@bookorbit/types'
import { ApiError } from '@/lib/api-json'

const mocks = vi.hoisted(() => ({
  fetchNotebookTrash: vi.fn<typeof import('../../api/notebook.api').fetchNotebookTrash>(),
  fetchNotebookReview: vi.fn<typeof import('../../api/notebook.api').fetchNotebookReview>(),
  restoreJournalEntry: vi.fn<typeof import('../../api/book-journal.api').restoreJournalEntry>(),
  purgeJournalEntry: vi.fn<typeof import('../../api/book-journal.api').purgeJournalEntry>(),
  restoreHighlight: vi.fn<typeof import('../../api/highlight.api').restoreHighlight>(),
  purgeHighlight: vi.fn<typeof import('../../api/highlight.api').purgeHighlight>(),
}))

vi.mock('../../api/notebook.api', () => ({ fetchNotebookTrash: mocks.fetchNotebookTrash, fetchNotebookReview: mocks.fetchNotebookReview }))
vi.mock('../../api/book-journal.api', () => ({ restoreJournalEntry: mocks.restoreJournalEntry, purgeJournalEntry: mocks.purgeJournalEntry }))
vi.mock('../../api/highlight.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/highlight.api')>()
  return { ...actual, restoreHighlight: mocks.restoreHighlight, purgeHighlight: mocks.purgeHighlight }
})

import { useNotebookReview } from '../useNotebookReview'
import { useNotebookTrash } from '../useNotebookTrash'

const highlight: NotebookHighlightEntry = {
  kind: 'highlight',
  id: 3,
  bookId: 9,
  clientId: null,
  createdAt: '2024-01-01T10:00:00.000Z',
  updatedAt: '2024-01-01T10:00:00.000Z',
  deletedAt: '2024-02-01T10:00:00.000Z',
  text: 'A passage',
  color: '#FACC15',
  style: 'highlight',
  note: null,
  chapterTitle: null,
  cfi: null,
  positionStatus: 'exact',
  origin: 'kobo',
  starredAt: null,
}

const journal: NotebookJournalItem = {
  kind: 'journal',
  id: 3,
  bookId: 9,
  clientId: '33333333-3333-4333-8333-333333333333',
  createdAt: '2024-01-01T10:00:00.000Z',
  updatedAt: '2024-01-01T10:00:00.000Z',
  deletedAt: '2024-02-02T10:00:00.000Z',
  body: 'A thought',
  quote: null,
  chapterTitle: null,
  positionPercent: null,
  cfi: null,
  positionSeconds: null,
}

describe('useNotebookTrash', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.fetchNotebookTrash.mockResolvedValue({ items: [journal, highlight], books: {}, nextCursor: null })
  })

  it('restores each kind through its own route and drops it from the list', async () => {
    const trash = useNotebookTrash()
    await flushPromises()
    mocks.restoreJournalEntry.mockResolvedValueOnce({} as BookJournalEntry)
    mocks.restoreHighlight.mockResolvedValueOnce(undefined)

    await expect(trash.restore(journal)).resolves.toEqual({ ok: true })
    await expect(trash.restore(highlight)).resolves.toEqual({ ok: true })

    expect(mocks.restoreJournalEntry).toHaveBeenCalledWith(9, journal.clientId)
    expect(mocks.restoreHighlight).toHaveBeenCalledWith(3)
    expect(trash.items.value).toEqual([])
  })

  it('reports a purge that waits on a synced device', async () => {
    const trash = useNotebookTrash()
    await flushPromises()
    mocks.purgeHighlight.mockRejectedValueOnce(new ApiError('wait', 409, ANNOTATION_PURGE_PENDING_DEVICE_SYNC, null))

    const result = await trash.purge(highlight)

    expect(result).toMatchObject({ ok: false, pendingDeviceSync: true })
    expect(trash.items.value).toHaveLength(2)
    expect(trash.isBusy(highlight)).toBe(false)
  })

  it('purges a journal entry through the permanent route', async () => {
    const trash = useNotebookTrash()
    await flushPromises()
    mocks.purgeJournalEntry.mockResolvedValueOnce(undefined)

    await expect(trash.purge(journal)).resolves.toEqual({ ok: true })

    expect(mocks.purgeJournalEntry).toHaveBeenCalledWith(9, journal.clientId)
    expect(trash.items.value.map((item) => item.kind)).toEqual(['highlight'])
  })
})

describe('useNotebookReview', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('asks for the day deck by date and steps through it to the end', async () => {
    const second = { ...highlight, id: 4, deletedAt: null }
    mocks.fetchNotebookReview.mockResolvedValueOnce({ items: [highlight, second], books: {} })
    const review = useNotebookReview()

    await review.loadDaily('2024-12-14')

    expect(mocks.fetchNotebookReview).toHaveBeenCalledWith({ date: '2024-12-14' })
    expect(review.current.value?.id).toBe(3)
    review.previous()
    expect(review.index.value).toBe(0)
    review.next()
    review.next()
    expect(review.finished.value).toBe(true)
    review.restart()
    expect(review.current.value?.id).toBe(3)
  })

  it('shuffles with a seed it can repeat', async () => {
    mocks.fetchNotebookReview.mockResolvedValue({ items: [highlight], books: {} })
    const review = useNotebookReview()

    await review.shuffle({ starred: true }, 1234)

    expect(mocks.fetchNotebookReview).toHaveBeenCalledWith({ starred: true, seed: 1234 })
    expect(review.mode.value).toBe('shuffle')
    expect(review.seed.value).toBe(1234)
  })
})
