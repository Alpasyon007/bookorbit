import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { BookJournalEntry } from '@bookorbit/types'
import { installNotebookMessages } from '../../__tests__/notebook-i18n'

const mocks = vi.hoisted(() => ({
  listJournalEntries: vi.fn<typeof import('../../api/book-journal.api').listJournalEntries>(),
  createJournalEntry: vi.fn<typeof import('../../api/book-journal.api').createJournalEntry>(),
  updateJournalEntry: vi.fn<typeof import('../../api/book-journal.api').updateJournalEntry>(),
  trashJournalEntry: vi.fn<typeof import('../../api/book-journal.api').trashJournalEntry>(),
  restoreJournalEntry: vi.fn<typeof import('../../api/book-journal.api').restoreJournalEntry>(),
  purgeJournalEntry: vi.fn<typeof import('../../api/book-journal.api').purgeJournalEntry>(),
  toast: { success: vi.fn<(message: string, options?: unknown) => void>(), error: vi.fn<(message: string) => void>() },
}))

vi.mock('../../api/book-journal.api', () => ({
  listJournalEntries: mocks.listJournalEntries,
  createJournalEntry: mocks.createJournalEntry,
  updateJournalEntry: mocks.updateJournalEntry,
  trashJournalEntry: mocks.trashJournalEntry,
  restoreJournalEntry: mocks.restoreJournalEntry,
  purgeJournalEntry: mocks.purgeJournalEntry,
}))
vi.mock('vue-sonner', () => ({ toast: mocks.toast }))

import BookJournalPanel from '../BookJournalPanel.vue'

const ConfirmDialogStub = {
  name: 'ConfirmDialog',
  props: ['open', 'title'],
  emits: ['confirm', 'cancel'],
  template: '<div v-if="open" data-testid="confirm"><span>{{ title }}</span><button data-testid="confirm-yes" @click="$emit(\'confirm\')" /></div>',
}

const stubs = { RouterLink: { template: '<a><slot /></a>' }, ConfirmDialog: ConfirmDialogStub }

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

async function mountPanel(initial: BookJournalEntry[]) {
  mocks.listJournalEntries.mockResolvedValueOnce(initial)
  const wrapper = mount(BookJournalPanel, { props: { bookId: 7 }, global: { stubs } })
  await flushPromises()
  return wrapper
}

describe('BookJournalPanel', () => {
  beforeAll(installNotebookMessages)

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows the empty state when the book has no journal yet', async () => {
    const wrapper = await mountPanel([])

    expect(wrapper.text()).toContain('No journal entries yet')
  })

  it('adds an entry from the composer and clears it', async () => {
    const wrapper = await mountPanel([])
    mocks.createJournalEntry.mockImplementationOnce(async (_bookId: number, payload: { clientId: string; body: string }) =>
      entry({ id: 3, clientId: payload.clientId, body: payload.body }),
    )

    await wrapper.get('[data-testid="journal-body"]').setValue('Loving the worldbuilding')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(mocks.createJournalEntry).toHaveBeenCalledWith(7, expect.objectContaining({ body: 'Loving the worldbuilding' }))
    expect(wrapper.findAll('[data-testid="journal-entry"]')).toHaveLength(1)
    expect((wrapper.get('[data-testid="journal-body"]').element as HTMLTextAreaElement).value).toBe('')
    expect(mocks.toast.success).toHaveBeenCalledWith('Journal entry added')
    expect(wrapper.emitted('changed')).toHaveLength(1)
  })

  it('offers retry when a new entry could not be saved', async () => {
    const wrapper = await mountPanel([])
    mocks.createJournalEntry.mockRejectedValueOnce(new Error('offline'))

    await wrapper.get('[data-testid="journal-body"]').setValue('Offline note')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[data-testid="journal-failed"]').exists()).toBe(true)
    mocks.createJournalEntry.mockImplementationOnce(async (_bookId: number, payload: { clientId: string }) =>
      entry({ id: 4, clientId: payload.clientId, body: 'Offline note' }),
    )
    await wrapper.get('[data-testid="journal-retry"]').trigger('click')
    await flushPromises()

    expect(mocks.createJournalEntry).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="journal-failed"]').exists()).toBe(false)
  })

  it('edits an entry in place', async () => {
    const stored = entry()
    const wrapper = await mountPanel([stored])
    mocks.updateJournalEntry.mockResolvedValueOnce({ ...stored, body: 'Second thoughts', updatedAt: '2024-05-02T10:00:00.000Z' })

    await wrapper.get('[data-testid="journal-edit"]').trigger('click')
    const editor = wrapper.findAll('[data-testid="journal-body"]').at(-1)!
    await editor.setValue('Second thoughts')
    await wrapper.findAll('form').at(-1)!.trigger('submit')
    await flushPromises()

    expect(mocks.updateJournalEntry).toHaveBeenCalledWith(7, stored.clientId, expect.objectContaining({ body: 'Second thoughts' }))
    expect(wrapper.text()).toContain('Second thoughts')
  })

  it('asks before deleting a trashed entry forever', async () => {
    const trashedEntry = entry({ deletedAt: '2024-06-01T00:00:00.000Z' })
    const wrapper = await mountPanel([])
    mocks.listJournalEntries.mockResolvedValueOnce([trashedEntry])
    mocks.purgeJournalEntry.mockResolvedValueOnce(undefined)

    await wrapper.get('[data-testid="journal-open-trash"]').trigger('click')
    await flushPromises()
    expect(mocks.listJournalEntries).toHaveBeenLastCalledWith(7, 'trashed')

    await wrapper.get('[data-testid="journal-purge"]').trigger('click')
    expect(mocks.purgeJournalEntry).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="confirm"]').text()).toContain('Delete forever?')

    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()

    expect(mocks.purgeJournalEntry).toHaveBeenCalledWith(7, trashedEntry.clientId)
    expect(wrapper.text()).toContain('No journal entries in the trash')
  })

  it('moves an entry to the trash with an undo', async () => {
    const stored = entry()
    const wrapper = await mountPanel([stored])
    mocks.trashJournalEntry.mockResolvedValueOnce(undefined)

    await wrapper.get('[data-testid="journal-trash"]').trigger('click')
    await flushPromises()

    expect(mocks.trashJournalEntry).toHaveBeenCalledWith(7, stored.clientId)
    const [message, options] = mocks.toast.success.mock.calls.at(-1)! as [string, { action: { label: string } }]
    expect(message).toBe('Journal entry moved to trash')
    expect(options.action.label).toBe('Undo')
  })
})
