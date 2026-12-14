import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import type { BookJournalEntry } from '@bookorbit/types'

const apiMocks = vi.hoisted(() => ({
  listJournalEntries: vi.fn<typeof import('../../api/book-journal.api').listJournalEntries>(),
  createJournalEntry: vi.fn<typeof import('../../api/book-journal.api').createJournalEntry>(),
  updateJournalEntry: vi.fn<typeof import('../../api/book-journal.api').updateJournalEntry>(),
  trashJournalEntry: vi.fn<typeof import('../../api/book-journal.api').trashJournalEntry>(),
  restoreJournalEntry: vi.fn<typeof import('../../api/book-journal.api').restoreJournalEntry>(),
  purgeJournalEntry: vi.fn<typeof import('../../api/book-journal.api').purgeJournalEntry>(),
}))

vi.mock('../../api/book-journal.api', () => apiMocks)

import { useBookJournal } from '../useBookJournal'

function entry(overrides: Partial<BookJournalEntry> = {}): BookJournalEntry {
  return {
    id: 1,
    clientId: '11111111-1111-4111-8111-111111111111',
    bookId: 7,
    body: 'First thoughts',
    quote: null,
    chapterTitle: null,
    positionPercent: null,
    cfi: null,
    positionSeconds: null,
    createdAt: '2024-05-01T10:00:00.000Z',
    updatedAt: '2024-05-01T10:00:00.000Z',
    deletedAt: null,
    ...overrides,
  }
}

async function mountJournal(initial: BookJournalEntry[] = []) {
  apiMocks.listJournalEntries.mockResolvedValueOnce(initial)
  const journal = useBookJournal(ref(7))
  await flushPromises()
  return journal
}

describe('useBookJournal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads the active entries newest first', async () => {
    const older = entry()
    const newer = entry({ id: 2, clientId: '22222222-2222-4222-8222-222222222222', createdAt: '2024-06-01T10:00:00.000Z' })
    const journal = await mountJournal([older, newer])

    expect(apiMocks.listJournalEntries).toHaveBeenCalledWith(7, 'active')
    expect(journal.entries.value.map((item) => item.id)).toEqual([2, 1])
  })

  it('shows a new entry at once, sending a client id and the time it was written', async () => {
    const journal = await mountJournal()
    let sent: { clientId: string; createdAt?: string; body: string; quote?: string | null } | undefined
    apiMocks.createJournalEntry.mockImplementationOnce(async (_bookId: number, payload: typeof sent) => {
      sent = payload
      return entry({ id: 5, clientId: payload!.clientId, body: payload!.body, createdAt: payload!.createdAt! })
    })

    const now = new Date('2024-07-01T08:00:00.000Z')
    const pending = journal.create({ body: '  A new idea  ', quote: '   ' }, now)
    expect(journal.entries.value[0]).toMatchObject({ body: 'A new idea', syncState: 'saving' })

    await expect(pending).resolves.toEqual({ ok: true })
    expect(sent).toMatchObject({ body: 'A new idea', quote: null, createdAt: now.toISOString() })
    expect(sent!.clientId).toMatch(/^[0-9a-f-]{36}$/)
    expect(journal.entries.value[0]).toMatchObject({ id: 5, syncState: null, pendingCreate: null })
  })

  it('keeps a failed create and resends it with the same client id', async () => {
    const journal = await mountJournal()
    apiMocks.createJournalEntry.mockRejectedValueOnce(new TypeError('offline'))

    const result = await journal.create({ body: 'Written on the train' })
    expect(result.ok).toBe(false)
    const failed = journal.entries.value[0]!
    expect(failed.syncState).toBe('failed')

    apiMocks.createJournalEntry.mockResolvedValueOnce(entry({ id: 8, clientId: failed.clientId, body: 'Written on the train' }))
    await expect(journal.retry(failed.clientId)).resolves.toEqual({ ok: true })

    const [firstCall, secondCall] = apiMocks.createJournalEntry.mock.calls
    expect(secondCall![1]).toEqual(firstCall![1])
    expect(journal.entries.value).toHaveLength(1)
    expect(journal.entries.value[0]).toMatchObject({ id: 8, syncState: null })
  })

  it('drops an unsent entry on discard', async () => {
    const journal = await mountJournal()
    apiMocks.createJournalEntry.mockRejectedValueOnce(new Error('nope'))
    await journal.create({ body: 'Draft' })

    journal.discard(journal.entries.value[0]!.clientId)

    expect(journal.entries.value).toEqual([])
  })

  it('rolls an edit back when the server refuses it', async () => {
    const journal = await mountJournal([entry()])
    apiMocks.updateJournalEntry.mockRejectedValueOnce(new Error('denied'))

    const result = await journal.update(entry().clientId, { body: 'Changed' })

    expect(result.ok).toBe(false)
    expect(apiMocks.updateJournalEntry).toHaveBeenCalledWith(7, entry().clientId, { body: 'Changed' })
    expect(journal.entries.value[0]).toMatchObject({ body: 'First thoughts', syncState: null })
  })

  it('moves an entry to the trash and back again', async () => {
    const stored = entry()
    const journal = await mountJournal([stored])
    apiMocks.trashJournalEntry.mockResolvedValueOnce(undefined)
    apiMocks.listJournalEntries.mockResolvedValueOnce([{ ...stored, deletedAt: '2024-07-02T00:00:00.000Z' }])
    apiMocks.restoreJournalEntry.mockResolvedValueOnce(stored)

    await expect(journal.trash(stored.clientId)).resolves.toEqual({ ok: true })
    expect(journal.entries.value).toEqual([])

    await journal.loadTrashed()
    expect(apiMocks.listJournalEntries).toHaveBeenLastCalledWith(7, 'trashed')
    expect(journal.trashed.value).toHaveLength(1)

    await expect(journal.restore(stored.clientId)).resolves.toEqual({ ok: true })
    expect(journal.trashed.value).toEqual([])
    expect(journal.entries.value.map((item) => item.clientId)).toEqual([stored.clientId])
  })

  it('puts a trashed entry back in place when the server refuses', async () => {
    const first = entry({ id: 1, clientId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', createdAt: '2024-06-02T00:00:00.000Z' })
    const second = entry({ id: 2, clientId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', createdAt: '2024-06-01T00:00:00.000Z' })
    const journal = await mountJournal([first, second])
    apiMocks.trashJournalEntry.mockRejectedValueOnce(new Error('denied'))

    await journal.trash(first.clientId)

    expect(journal.entries.value.map((item) => item.id)).toEqual([1, 2])
  })

  it('purges a trashed entry for good', async () => {
    const stored = entry({ deletedAt: '2024-07-02T00:00:00.000Z' })
    const journal = await mountJournal([])
    apiMocks.listJournalEntries.mockResolvedValueOnce([stored])
    apiMocks.purgeJournalEntry.mockResolvedValueOnce(undefined)
    await journal.loadTrashed()

    await expect(journal.purge(stored.clientId)).resolves.toEqual({ ok: true })

    expect(apiMocks.purgeJournalEntry).toHaveBeenCalledWith(7, stored.clientId)
    expect(journal.trashed.value).toEqual([])
  })
})
