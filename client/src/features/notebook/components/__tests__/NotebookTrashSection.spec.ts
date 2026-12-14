import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import type { NotebookJournalItem } from '@bookorbit/types'
import { ApiError } from '@/lib/api-json'
import type { NotebookPurgeOutcome, NotebookTrashItem } from '../../composables/useNotebookTrash'
import { installNotebookMessages } from '../../__tests__/notebook-i18n'

const mocks = vi.hoisted(() => ({
  restore: vi.fn<(item: NotebookTrashItem) => Promise<{ ok: true } | { ok: false; reason: unknown }>>(),
  purge: vi.fn<(item: NotebookTrashItem) => Promise<NotebookPurgeOutcome>>(),
  reload: vi.fn<() => Promise<void>>(),
  loadMore: vi.fn<() => Promise<void>>(),
  toast: { success: vi.fn<(message: string) => void>(), error: vi.fn<(message: string) => void>() },
}))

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

const state = {
  items: ref<NotebookJournalItem[]>([journal]),
  error: ref<unknown>(null),
  loading: ref(false),
  loaded: ref(true),
}

vi.mock('../../composables/useNotebookTrash', () => ({
  useNotebookTrash: () => ({
    items: state.items,
    error: state.error,
    loading: state.loading,
    loaded: state.loaded,
    loadingMore: ref(false),
    hasMore: ref(false),
    books: ref({}),
    reload: mocks.reload,
    loadMore: mocks.loadMore,
    restore: mocks.restore,
    purge: mocks.purge,
    isBusy: () => false,
  }),
}))
vi.mock('vue-sonner', () => ({ toast: mocks.toast }))

import NotebookTrashSection from '../NotebookTrashSection.vue'

const stubs = {
  NotebookVirtualList: {
    props: ['items'],
    template: '<div><template v-for="(item, index) in items" :key="index"><slot :item="item" :index="index" /></template></div>',
  },
  NotebookEntryCard: { props: ['entry'], template: '<div class="card">{{ entry.body }}</div>' },
  ConfirmDialog: {
    props: ['open'],
    emits: ['confirm', 'cancel'],
    template: '<div v-if="open" data-testid="confirm"><button data-testid="confirm-yes" @click="$emit(\'confirm\')" /></div>',
  },
}

function mountSection() {
  return mount(NotebookTrashSection, { global: { stubs } })
}

describe('NotebookTrashSection', () => {
  beforeAll(installNotebookMessages)

  beforeEach(() => {
    vi.clearAllMocks()
    state.items.value = [journal]
    state.error.value = null
    state.loaded.value = true
  })

  it('restores straight away and tells the page its counts changed', async () => {
    mocks.restore.mockResolvedValueOnce({ ok: true })
    const wrapper = mountSection()

    await wrapper.get('[data-testid="trash-restore"]').trigger('click')
    await flushPromises()

    expect(mocks.restore).toHaveBeenCalledWith(journal)
    expect(mocks.toast.success).toHaveBeenCalledWith('Restored')
    expect(wrapper.emitted('changed')).toHaveLength(1)
  })

  it('only deletes forever after confirmation', async () => {
    mocks.purge.mockResolvedValueOnce({ ok: true })
    const wrapper = mountSection()

    await wrapper.get('[data-testid="trash-purge"]').trigger('click')
    expect(mocks.purge).not.toHaveBeenCalled()

    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()

    expect(mocks.purge).toHaveBeenCalledWith(journal)
    expect(mocks.toast.success).toHaveBeenCalledWith('Deleted forever')
    expect(wrapper.find('[data-testid="confirm"]').exists()).toBe(false)
  })

  it('explains a deletion still waiting on a device', async () => {
    mocks.purge.mockResolvedValueOnce({ ok: false, pendingDeviceSync: true, reason: null })
    const wrapper = mountSection()

    await wrapper.get('[data-testid="trash-purge"]').trigger('click')
    await wrapper.get('[data-testid="confirm-yes"]').trigger('click')
    await flushPromises()

    expect(mocks.toast.error).toHaveBeenCalledWith('A synced device has not confirmed this deletion yet. Try again after it syncs.')
  })

  it('shows the empty trash and the switched-off server states', async () => {
    state.items.value = []
    const empty = mountSection()
    expect(empty.text()).toContain('The trash is empty')

    state.loaded.value = false
    state.error.value = new ApiError('nope', 403, 'APP_ATTEST_REQUIRED', null)
    const off = mountSection()
    expect(off.text()).toContain('The notebook is not available')
  })
})
