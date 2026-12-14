import { ref, shallowRef } from 'vue'
import type { NotebookBookLabel, NotebookOnThisDayYear } from '@bookorbit/types'
import { createRequestGeneration } from '@/lib/async'
import { fetchNotebookOnThisDay } from '../api/notebook.api'

/** Entries written on a calendar day in earlier years, newest year first. */
export function useNotebookOnThisDay() {
  const date = ref<string | null>(null)
  const years = shallowRef<NotebookOnThisDayYear[]>([])
  const books = shallowRef<Record<string, NotebookBookLabel>>({})
  const loading = ref(false)
  const loaded = ref(false)
  const error = shallowRef<unknown>(null)
  const generation = createRequestGeneration()

  async function load(day: string, timeZone?: string): Promise<void> {
    const token = generation.begin()
    loading.value = true
    error.value = null
    try {
      const response = await fetchNotebookOnThisDay({ date: day, tz: timeZone })
      if (!generation.isCurrent(token)) return
      date.value = response.date
      years.value = response.years
      books.value = response.books
      loaded.value = true
    } catch (reason) {
      if (!generation.isCurrent(token)) return
      error.value = reason
      years.value = []
    } finally {
      if (generation.isCurrent(token)) loading.value = false
    }
  }

  return { date, years, books, loading, loaded, error, load }
}
