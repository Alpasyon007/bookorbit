import { ref, shallowRef, watch } from 'vue'
import type { NotebookOverview } from '@bookorbit/types'
import { createRequestGeneration } from '@/lib/async'
import { fetchNotebookOverview, type NotebookFilterParams } from '../api/notebook.api'

/**
 * The counts behind the kind chips and the side rail, for the same filters as the stream minus kinds.
 * A `null` from `params` means the caller already holds the counts it needs, so nothing is asked.
 */
export function useNotebookOverview(params: () => NotebookFilterParams | null, options: { immediate?: boolean } = {}) {
  const overview = shallowRef<NotebookOverview | null>(null)
  const loading = ref(false)
  const error = shallowRef<unknown>(null)
  const generation = createRequestGeneration()

  async function reload(): Promise<void> {
    const filters = params()
    const token = generation.begin()
    if (filters === null) {
      overview.value = null
      loading.value = false
      error.value = null
      return
    }
    loading.value = true
    error.value = null
    try {
      const next = await fetchNotebookOverview(filters)
      if (generation.isCurrent(token)) overview.value = next
    } catch (reason) {
      if (generation.isCurrent(token)) error.value = reason
    } finally {
      if (generation.isCurrent(token)) loading.value = false
    }
  }

  watch(
    () => JSON.stringify(params()),
    () => {
      void reload()
    },
    { immediate: options.immediate ?? true },
  )

  return { overview, loading, error, reload }
}
