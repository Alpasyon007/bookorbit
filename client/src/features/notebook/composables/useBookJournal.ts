import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import type { BookJournalEntry, BookJournalEntryCreate, BookJournalEntryUpdate } from '@bookorbit/types'
import { createRequestGeneration } from '@/lib/async'
import { createUuid } from '@/lib/uuid'
import {
  createJournalEntry,
  listJournalEntries,
  purgeJournalEntry,
  restoreJournalEntry,
  trashJournalEntry,
  updateJournalEntry,
} from '../api/book-journal.api'

export type JournalSyncState = 'saving' | 'failed'

/** A journal entry as the page holds it: a stored row, or one still on its way to the server. */
export interface JournalEntryView extends BookJournalEntry {
  syncState: JournalSyncState | null
  /** The create request to resend for an entry the server has not confirmed. Same client id, so a resend is safe. */
  pendingCreate: BookJournalEntryCreate | null
}

export interface JournalDraft {
  body: string
  quote?: string | null
  chapterTitle?: string | null
  positionPercent?: number | null
}

export type JournalResult = { ok: true } | { ok: false; reason: unknown }

function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' ? null : trimmed
}

function toView(entry: BookJournalEntry): JournalEntryView {
  return { ...entry, syncState: null, pendingCreate: null }
}

function toRow(view: JournalEntryView): BookJournalEntry {
  return {
    id: view.id,
    clientId: view.clientId,
    bookId: view.bookId,
    body: view.body,
    quote: view.quote,
    chapterTitle: view.chapterTitle,
    positionPercent: view.positionPercent,
    cfi: view.cfi,
    positionSeconds: view.positionSeconds,
    createdAt: view.createdAt,
    updatedAt: view.updatedAt,
    deletedAt: view.deletedAt,
  }
}

/** Newest first; the id breaks ties between entries written in the same instant. */
function newestFirst<T extends BookJournalEntry>(list: T[]): T[] {
  return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
}

/**
 * Full journal CRUD for one book. Every entry is addressed by a client-generated UUID, so a create
 * shows at once, survives a failed request, and can be resent without ever producing a duplicate.
 * Edits, trashing and restoring are optimistic and roll back when the server refuses them.
 */
export function useBookJournal(bookId: Ref<number>) {
  const entries = ref<JournalEntryView[]>([])
  const trashed = ref<BookJournalEntry[]>([])
  const loading = ref(false)
  const loaded = ref(false)
  const error = shallowRef<unknown>(null)
  const trashedLoading = ref(false)
  const trashedLoaded = ref(false)
  const trashedError = shallowRef<unknown>(null)
  const busy = ref<Set<string>>(new Set())
  const generation = createRequestGeneration()

  const count = computed(() => entries.value.length)

  function setBusy(clientId: string, value: boolean) {
    const next = new Set(busy.value)
    if (value) next.add(clientId)
    else next.delete(clientId)
    busy.value = next
  }

  function isBusy(clientId: string): boolean {
    return busy.value.has(clientId)
  }

  async function load(): Promise<void> {
    const token = generation.begin()
    const id = bookId.value
    loading.value = true
    error.value = null
    try {
      const list = await listJournalEntries(id, 'active')
      if (!generation.isCurrent(token)) return
      const unsent = entries.value.filter((entry) => entry.pendingCreate && entry.bookId === id)
      const stored = new Set(list.map((entry) => entry.clientId))
      entries.value = newestFirst([...list.map(toView), ...unsent.filter((entry) => !stored.has(entry.clientId))])
      loaded.value = true
    } catch (reason) {
      if (generation.isCurrent(token)) error.value = reason
    } finally {
      if (generation.isCurrent(token)) loading.value = false
    }
  }

  async function loadTrashed(): Promise<void> {
    const token = generation.current()
    trashedLoading.value = true
    trashedError.value = null
    try {
      const list = await listJournalEntries(bookId.value, 'trashed')
      if (!generation.isCurrent(token)) return
      trashed.value = [...list].sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
      trashedLoaded.value = true
    } catch (reason) {
      if (generation.isCurrent(token)) trashedError.value = reason
    } finally {
      if (generation.isCurrent(token)) trashedLoading.value = false
    }
  }

  function findIndex(clientId: string): number {
    return entries.value.findIndex((entry) => entry.clientId === clientId)
  }

  function patchEntry(clientId: string, next: Partial<JournalEntryView>) {
    entries.value = entries.value.map((entry) => (entry.clientId === clientId ? { ...entry, ...next } : entry))
  }

  async function submitCreate(clientId: string): Promise<JournalResult> {
    const entry = entries.value.find((candidate) => candidate.clientId === clientId)
    const payload = entry?.pendingCreate
    if (!entry || !payload) return { ok: false, reason: null }
    const id = entry.bookId
    patchEntry(clientId, { syncState: 'saving' })
    try {
      const stored = await createJournalEntry(id, payload)
      if (stored.deletedAt) {
        entries.value = entries.value.filter((candidate) => candidate.clientId !== clientId)
      } else {
        entries.value = newestFirst(entries.value.map((candidate) => (candidate.clientId === clientId ? toView(stored) : candidate)))
      }
      return { ok: true }
    } catch (reason) {
      patchEntry(clientId, { syncState: 'failed' })
      return { ok: false, reason }
    }
  }

  /** Shows the entry straight away and keeps it, marked unsaved, if the server cannot be reached. */
  function create(draft: JournalDraft, now: Date = new Date()): Promise<JournalResult> {
    const body = draft.body.trim()
    if (body === '') return Promise.resolve({ ok: false, reason: null })
    const clientId = createUuid()
    const createdAt = now.toISOString()
    const payload: BookJournalEntryCreate = {
      clientId,
      body,
      quote: blankToNull(draft.quote),
      chapterTitle: blankToNull(draft.chapterTitle),
      positionPercent: draft.positionPercent ?? null,
      createdAt,
    }
    const optimistic: JournalEntryView = {
      id: -Date.now(),
      clientId,
      bookId: bookId.value,
      body,
      quote: payload.quote ?? null,
      chapterTitle: payload.chapterTitle ?? null,
      positionPercent: payload.positionPercent ?? null,
      cfi: null,
      positionSeconds: null,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
      syncState: 'saving',
      pendingCreate: payload,
    }
    entries.value = newestFirst([optimistic, ...entries.value])
    return submitCreate(clientId)
  }

  function retry(clientId: string): Promise<JournalResult> {
    return submitCreate(clientId)
  }

  /** Drops an entry the server never stored. Stored entries go through `trash` instead. */
  function discard(clientId: string): void {
    entries.value = entries.value.filter((entry) => !(entry.clientId === clientId && entry.pendingCreate))
  }

  async function update(clientId: string, draft: JournalDraft): Promise<JournalResult> {
    const index = findIndex(clientId)
    const previous = entries.value[index]
    if (!previous || previous.pendingCreate) return { ok: false, reason: null }
    const body = draft.body.trim()
    if (body === '') return { ok: false, reason: null }
    const patch: BookJournalEntryUpdate = { body }
    if (draft.quote !== undefined) patch.quote = blankToNull(draft.quote)
    if (draft.chapterTitle !== undefined) patch.chapterTitle = blankToNull(draft.chapterTitle)
    if (draft.positionPercent !== undefined) patch.positionPercent = draft.positionPercent
    patchEntry(clientId, { ...patch, syncState: 'saving' })
    setBusy(clientId, true)
    try {
      const stored = await updateJournalEntry(previous.bookId, clientId, patch)
      patchEntry(clientId, { ...stored, syncState: null, pendingCreate: null })
      return { ok: true }
    } catch (reason) {
      patchEntry(clientId, previous)
      return { ok: false, reason }
    } finally {
      setBusy(clientId, false)
    }
  }

  async function trash(clientId: string): Promise<JournalResult> {
    const index = findIndex(clientId)
    const previous = entries.value[index]
    if (!previous || previous.pendingCreate) return { ok: false, reason: null }
    entries.value = entries.value.filter((entry) => entry.clientId !== clientId)
    setBusy(clientId, true)
    try {
      await trashJournalEntry(previous.bookId, clientId)
      if (trashedLoaded.value) trashed.value = [{ ...toRow(previous), deletedAt: new Date().toISOString() }, ...trashed.value]
      return { ok: true }
    } catch (reason) {
      const list = [...entries.value]
      list.splice(Math.min(index, list.length), 0, previous)
      entries.value = list
      return { ok: false, reason }
    } finally {
      setBusy(clientId, false)
    }
  }

  async function restore(clientId: string): Promise<JournalResult> {
    const previous = trashed.value.find((entry) => entry.clientId === clientId)
    if (!previous) return { ok: false, reason: null }
    setBusy(clientId, true)
    try {
      const stored = await restoreJournalEntry(previous.bookId, clientId)
      trashed.value = trashed.value.filter((entry) => entry.clientId !== clientId)
      entries.value = newestFirst([toView(stored), ...entries.value.filter((entry) => entry.clientId !== clientId)])
      return { ok: true }
    } catch (reason) {
      return { ok: false, reason }
    } finally {
      setBusy(clientId, false)
    }
  }

  async function purge(clientId: string): Promise<JournalResult> {
    const previous = trashed.value.find((entry) => entry.clientId === clientId)
    if (!previous) return { ok: false, reason: null }
    setBusy(clientId, true)
    try {
      await purgeJournalEntry(previous.bookId, clientId)
      trashed.value = trashed.value.filter((entry) => entry.clientId !== clientId)
      return { ok: true }
    } catch (reason) {
      return { ok: false, reason }
    } finally {
      setBusy(clientId, false)
    }
  }

  watch(
    bookId,
    () => {
      generation.invalidate()
      entries.value = []
      trashed.value = []
      loaded.value = false
      trashedLoaded.value = false
      error.value = null
      trashedError.value = null
      void load()
    },
    { immediate: true },
  )

  return {
    entries,
    trashed,
    count,
    loading,
    loaded,
    error,
    trashedLoading,
    trashedLoaded,
    trashedError,
    load,
    loadTrashed,
    create,
    retry,
    discard,
    update,
    trash,
    restore,
    purge,
    isBusy,
  }
}
