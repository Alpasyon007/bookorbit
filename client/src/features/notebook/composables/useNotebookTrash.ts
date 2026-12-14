import { ref } from 'vue'
import type { NotebookBookLabel, NotebookHighlightEntry, NotebookJournalItem, NotebookTrashResponse } from '@bookorbit/types'
import { purgeJournalEntry, restoreJournalEntry } from '../api/book-journal.api'
import { fetchNotebookTrash } from '../api/notebook.api'
import { isPendingDeviceSync, purgeHighlight, restoreHighlight } from '../api/highlight.api'
import { mergeBookLabels, notebookEntryKey } from '../lib/notebook-entry'
import { useCursorPager } from './useCursorPager'

export type NotebookTrashItem = NotebookHighlightEntry | NotebookJournalItem

export type NotebookPurgeOutcome = { ok: true } | { ok: false; pendingDeviceSync: boolean; reason: unknown }

/** Deleted highlights and journal entries across books, newest deletion first. */
export function useNotebookTrash(options: { immediate?: boolean } = {}) {
  const books = ref<Record<string, NotebookBookLabel>>({})
  const busyKeys = ref<Set<string>>(new Set())

  const pager = useCursorPager<NotebookTrashItem, NotebookTrashResponse>({
    fetchPage: (cursor) => fetchNotebookTrash({ cursor }),
    itemsOf: (page) => page.items,
    keyOf: notebookEntryKey,
    onPage: (page, append) => {
      books.value = append ? mergeBookLabels(books.value, page.books) : page.books
    },
  })

  if (options.immediate ?? true) void pager.reload()

  function setBusy(key: string, busy: boolean) {
    const next = new Set(busyKeys.value)
    if (busy) next.add(key)
    else next.delete(key)
    busyKeys.value = next
  }

  async function withRow<T>(item: NotebookTrashItem, action: () => Promise<T>): Promise<T> {
    const key = notebookEntryKey(item)
    setBusy(key, true)
    try {
      return await action()
    } finally {
      setBusy(key, false)
    }
  }

  async function restore(item: NotebookTrashItem): Promise<{ ok: true } | { ok: false; reason: unknown }> {
    return withRow(item, async () => {
      try {
        if (item.kind === 'journal') await restoreJournalEntry(item.bookId, item.clientId)
        else await restoreHighlight(item.id)
        pager.remove(notebookEntryKey(item))
        return { ok: true as const }
      } catch (reason) {
        return { ok: false as const, reason }
      }
    })
  }

  async function purge(item: NotebookTrashItem): Promise<NotebookPurgeOutcome> {
    return withRow(item, async () => {
      try {
        if (item.kind === 'journal') await purgeJournalEntry(item.bookId, item.clientId)
        else await purgeHighlight(item.id)
        pager.remove(notebookEntryKey(item))
        return { ok: true as const }
      } catch (reason) {
        return { ok: false as const, pendingDeviceSync: isPendingDeviceSync(reason), reason }
      }
    })
  }

  function isBusy(item: NotebookTrashItem): boolean {
    return busyKeys.value.has(notebookEntryKey(item))
  }

  return { ...pager, books, restore, purge, isBusy }
}
