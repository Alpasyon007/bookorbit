import { computed, ref } from 'vue'
import type { BookQuery, BooksPage } from '@bookorbit/types'
import { apiJson, jsonBody } from '@/lib/api-json'
import { useMergeBookPicker } from '@/features/book/composables/useMergeBookPicker'
import { pageBookFromCard, type PageBook } from '../lib/pageBook'

/** Enough to cover the few books anyone reads at once, with room for the ones without an EPUB. */
const RECENT_LIMIT = 12

const RECENT_QUERY: BookQuery = {
  filter: { type: 'group', join: 'AND', rules: [{ type: 'rule', field: 'readProgress', operator: 'isInProgress' }] },
  sort: [{ field: 'lastReadAt', dir: 'desc' }],
  pagination: { page: 0, size: RECENT_LIMIT },
}

/** The books a page photo is likely from: the ones being read, most recent first, and a search over the rest. */
export function usePageBookChoices() {
  const picker = useMergeBookPicker()
  const recent = ref<PageBook[]>([])
  const recentLoading = ref(false)
  const recentFailed = ref(false)

  const searching = computed(() => picker.query.value.trim().length > 0)
  const results = computed(() => picker.results.value.map((card) => ({ card, book: pageBookFromCard(card) })))

  async function loadRecent(): Promise<void> {
    recentLoading.value = true
    recentFailed.value = false
    try {
      const page = await apiJson<BooksPage>('/api/v1/books/query', jsonBody('POST', RECENT_QUERY), 'bookorbitpp.cameraScan.page.recentFailed')
      recent.value = page.items.map(pageBookFromCard).filter((book): book is PageBook => book !== null)
    } catch {
      recentFailed.value = true
    } finally {
      recentLoading.value = false
    }
  }

  function search(term: string): void {
    picker.search(null, term)
  }

  return {
    query: picker.query,
    searching,
    searchPending: picker.searching,
    searchFailed: picker.failed,
    results,
    recent,
    recentLoading,
    recentFailed,
    loadRecent,
    search,
  }
}
