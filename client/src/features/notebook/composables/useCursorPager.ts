import { computed, ref, shallowRef, type Ref } from 'vue'
import { createRequestGeneration } from '@/lib/async'

interface CursorPage {
  nextCursor: string | null
}

/**
 * One cursor-paged list: the first page on `reload`, the next on `loadMore`, and nothing from a
 * request that a newer `reload` has overtaken. Pages append in order, deduplicated by key, so a
 * row that moved between two requests is never drawn twice.
 */
export function useCursorPager<TItem, TPage extends CursorPage>(options: {
  fetchPage: (cursor: string | null) => Promise<TPage>
  itemsOf: (page: TPage) => TItem[]
  keyOf: (item: TItem) => string
  /** Sees every accepted page, to collect what it carries beside its rows (book labels). */
  onPage?: (page: TPage, append: boolean) => void
}) {
  const items = shallowRef<TItem[]>([]) as Ref<TItem[]>
  const loading = ref(false)
  const loadingMore = ref(false)
  const loaded = ref(false)
  const error = shallowRef<unknown>(null)
  const nextCursor = ref<string | null>(null)
  const generation = createRequestGeneration()

  const hasMore = computed(() => nextCursor.value !== null)

  async function reload(): Promise<void> {
    const token = generation.begin()
    loading.value = true
    loadingMore.value = false
    error.value = null
    try {
      const page = await options.fetchPage(null)
      if (!generation.isCurrent(token)) return
      options.onPage?.(page, false)
      items.value = dedupe(options.itemsOf(page))
      nextCursor.value = page.nextCursor
      loaded.value = true
    } catch (reason) {
      if (!generation.isCurrent(token)) return
      error.value = reason
      items.value = []
      nextCursor.value = null
    } finally {
      if (generation.isCurrent(token)) loading.value = false
    }
  }

  async function loadMore(): Promise<void> {
    const cursor = nextCursor.value
    if (cursor === null || loading.value || loadingMore.value) return
    const token = generation.current()
    loadingMore.value = true
    try {
      const page = await options.fetchPage(cursor)
      if (!generation.isCurrent(token)) return
      options.onPage?.(page, true)
      items.value = dedupe([...items.value, ...options.itemsOf(page)])
      nextCursor.value = page.nextCursor
    } catch (reason) {
      if (generation.isCurrent(token)) error.value = reason
    } finally {
      if (generation.isCurrent(token)) loadingMore.value = false
    }
  }

  function dedupe(list: TItem[]): TItem[] {
    const seen = new Set<string>()
    return list.filter((item) => {
      const key = options.keyOf(item)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }

  function remove(key: string): TItem | null {
    const index = items.value.findIndex((item) => options.keyOf(item) === key)
    if (index < 0) return null
    const removed = items.value[index]!
    items.value = items.value.filter((_, at) => at !== index)
    return removed
  }

  function replace(key: string, next: TItem): void {
    items.value = items.value.map((item) => (options.keyOf(item) === key ? next : item))
  }

  /** Puts a row back where it was, for an optimistic removal the server refused. */
  function insertAt(index: number, item: TItem): void {
    const list = [...items.value]
    list.splice(Math.min(Math.max(index, 0), list.length), 0, item)
    items.value = dedupe(list)
  }

  function indexOf(key: string): number {
    return items.value.findIndex((item) => options.keyOf(item) === key)
  }

  return { items, loading, loadingMore, loaded, error, hasMore, reload, loadMore, remove, replace, insertAt, indexOf }
}
