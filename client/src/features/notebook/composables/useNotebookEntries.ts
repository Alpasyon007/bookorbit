import { ref, watch } from 'vue'
import type { NotebookBookLabel, NotebookEntriesResponse, NotebookEntry } from '@bookorbit/types'
import { fetchNotebookEntries, type NotebookEntriesParams } from '../api/notebook.api'
import { mergeBookLabels, notebookEntryKey } from '../lib/notebook-entry'
import { useCursorPager } from './useCursorPager'

/**
 * The Notebook's entry stream for whatever filters `params` returns. A change to any filter starts
 * over from the first page; scrolling asks for the next one.
 */
export function useNotebookEntries(params: () => Omit<NotebookEntriesParams, 'cursor'>, options: { immediate?: boolean } = {}) {
  const books = ref<Record<string, NotebookBookLabel>>({})

  const pager = useCursorPager<NotebookEntry, NotebookEntriesResponse>({
    fetchPage: (cursor) => fetchNotebookEntries({ ...params(), cursor }),
    itemsOf: (page) => page.items,
    keyOf: notebookEntryKey,
    onPage: (page, append) => {
      books.value = append ? mergeBookLabels(books.value, page.books) : page.books
    },
  })

  watch(
    () => JSON.stringify(params()),
    () => {
      void pager.reload()
    },
    { immediate: options.immediate ?? true },
  )

  function bookOf(entry: NotebookEntry): NotebookBookLabel | undefined {
    return books.value[String(entry.bookId)]
  }

  return { ...pager, books, bookOf }
}
