import { watch } from 'vue'
import type { NotebookBookRow, NotebookBooksResponse } from '@bookorbit/types'
import { fetchNotebookBooks } from '../api/notebook.api'
import { useCursorPager } from './useCursorPager'

/** Books with notebook entries, most recent activity first, one cursor page at a time. */
export function useNotebookBooks(query: () => string, options: { immediate?: boolean } = {}) {
  const pager = useCursorPager<NotebookBookRow, NotebookBooksResponse>({
    fetchPage: (cursor) => fetchNotebookBooks({ q: query(), cursor }),
    itemsOf: (page) => page.items,
    keyOf: (row) => String(row.book.id),
  })

  watch(
    query,
    () => {
      void pager.reload()
    },
    { immediate: options.immediate ?? true },
  )

  return pager
}
