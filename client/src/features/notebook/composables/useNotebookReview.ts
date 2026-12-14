import { computed, ref, shallowRef } from 'vue'
import type { NotebookBookLabel, NotebookHighlightEntry } from '@bookorbit/types'
import { createRequestGeneration } from '@/lib/async'
import { fetchNotebookReview, type NotebookFilterParams } from '../api/notebook.api'

export type NotebookReviewMode = 'daily' | 'shuffle'

function randomSeed(): number {
  return Math.floor(Math.random() * 2_000_000_000) + 1
}

/**
 * Review mode: the day's deck (stable for that date) or a seeded shuffle through the highlights the
 * filters match. One card at a time; `index === items.length` is the finished state.
 */
export function useNotebookReview() {
  const mode = ref<NotebookReviewMode>('daily')
  const items = shallowRef<NotebookHighlightEntry[]>([])
  const books = shallowRef<Record<string, NotebookBookLabel>>({})
  const index = ref(0)
  const loading = ref(false)
  const loaded = ref(false)
  const error = shallowRef<unknown>(null)
  const seed = ref<number | null>(null)
  const generation = createRequestGeneration()

  const current = computed(() => items.value[index.value] ?? null)
  const finished = computed(() => loaded.value && items.value.length > 0 && index.value >= items.value.length)
  const currentBook = computed(() => (current.value ? books.value[String(current.value.bookId)] : undefined))

  async function run(request: () => ReturnType<typeof fetchNotebookReview>): Promise<void> {
    const token = generation.begin()
    loading.value = true
    error.value = null
    try {
      const response = await request()
      if (!generation.isCurrent(token)) return
      items.value = response.items
      books.value = response.books
      index.value = 0
      loaded.value = true
    } catch (reason) {
      if (!generation.isCurrent(token)) return
      error.value = reason
      items.value = []
    } finally {
      if (generation.isCurrent(token)) loading.value = false
    }
  }

  function loadDaily(date: string): Promise<void> {
    mode.value = 'daily'
    seed.value = null
    return run(() => fetchNotebookReview({ date }))
  }

  function shuffle(filters: NotebookFilterParams = {}, nextSeed: number = randomSeed()): Promise<void> {
    mode.value = 'shuffle'
    seed.value = nextSeed
    return run(() => fetchNotebookReview({ ...filters, seed: nextSeed }))
  }

  function next(): void {
    if (index.value < items.value.length) index.value += 1
  }

  function previous(): void {
    if (index.value > 0) index.value -= 1
  }

  function restart(): void {
    index.value = 0
  }

  return { mode, items, books, index, current, currentBook, finished, loading, loaded, error, seed, loadDaily, shuffle, next, previous, restart }
}
