import { onScopeDispose, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import type { YearReviewResponse } from '@bookorbit/types'
import { fetchYearReview, fetchYearsWithReads, YearReviewRequestError } from '../api/yearReviewApi'

export type YearReviewStatus = 'loading' | 'ready' | 'error' | 'unavailable' | 'invalid-year'

function statusOf(error: unknown): YearReviewStatus {
  if (!(error instanceof YearReviewRequestError)) return 'error'
  if (error.status === 403 || error.status === 404) return 'unavailable'
  if (error.status === 400) return 'invalid-year'
  return 'error'
}

export function useYearReview(year: MaybeRefOrGetter<number>) {
  const review = shallowRef<YearReviewResponse | null>(null)
  const status = ref<YearReviewStatus>('loading')
  let controller: AbortController | null = null

  async function load(): Promise<void> {
    controller?.abort()
    const current = new AbortController()
    controller = current
    status.value = 'loading'
    try {
      const data = await fetchYearReview(toValue(year), current.signal)
      if (current.signal.aborted) return
      review.value = data
      status.value = 'ready'
    } catch (error) {
      if (current.signal.aborted) return
      review.value = null
      status.value = statusOf(error)
    }
  }

  watch(() => toValue(year), load, { immediate: true })
  onScopeDispose(() => controller?.abort())

  return { review, status, reload: load }
}

/** Years the picker can offer. A failed lookup leaves only the current year, which always works. */
export function useReviewYears(currentYear: MaybeRefOrGetter<number>) {
  const years = ref<number[]>([])
  const controller = new AbortController()

  async function load(): Promise<void> {
    try {
      years.value = await fetchYearsWithReads(toValue(currentYear), controller.signal)
    } catch {
      years.value = []
    }
  }

  void load()
  onScopeDispose(() => controller.abort())

  return { years }
}
