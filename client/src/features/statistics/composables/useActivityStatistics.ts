import { onScopeDispose, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import type {
  ActivityCalendarResponse,
  ActivityCompletionSpeedResponse,
  ActivityDayDetailResponse,
  ActivityGenreTimeResponse,
  ActivityMediaBucket,
  ActivityPaceDetailResponse,
  ActivitySessionPatternsResponse,
} from '@bookorbit/types'
import {
  ActivityRequestError,
  fetchActivityCalendar,
  fetchActivityCompletionSpeed,
  fetchActivityDay,
  fetchActivityGenreTime,
  fetchActivityPace,
  fetchActivitySessionPatterns,
  type ActivityQuery,
} from '../api/activity.api'
import { useStatisticsConfig } from './useStatisticsConfig'

export type ActivityStatus = 'idle' | 'loading' | 'ready' | 'error' | 'unavailable'

/**
 * One activity request that follows its inputs. A newer request aborts the one in flight, so a quick
 * change of year or filter never lets an older answer land last. A null input clears the data.
 */
export function useActivityQuery<I, T>(input: () => I | null, fetcher: (input: I, signal: AbortSignal) => Promise<T>) {
  const data = shallowRef<T | null>(null)
  const status = ref<ActivityStatus>('idle')
  let controller: AbortController | null = null

  async function load(): Promise<void> {
    controller?.abort()
    const value = input()
    if (value === null) {
      controller = null
      data.value = null
      status.value = 'idle'
      return
    }
    const current = new AbortController()
    controller = current
    status.value = 'loading'
    try {
      const next = await fetcher(value, current.signal)
      if (current.signal.aborted) return
      data.value = next
      status.value = 'ready'
    } catch (error) {
      if (current.signal.aborted) return
      status.value = error instanceof ActivityRequestError && (error.status === 403 || error.status === 404) ? 'unavailable' : 'error'
    }
  }

  watch(() => JSON.stringify(input()), load, { immediate: true })
  onScopeDispose(() => controller?.abort())

  return { data, status, reload: load }
}

function useLibraryIds(): () => number[] {
  const { filters } = useStatisticsConfig()
  return () => [...filters.value.libraryIds]
}

export function useActivityCalendar(year: MaybeRefOrGetter<number>) {
  const libraryIds = useLibraryIds()
  return useActivityQuery<{ year: number } & ActivityQuery, ActivityCalendarResponse>(
    () => ({ year: toValue(year), libraryIds: libraryIds() }),
    ({ year: value, ...query }, signal) => fetchActivityCalendar(value, query, signal),
  )
}

export function useActivityDay(day: MaybeRefOrGetter<string | null>) {
  const libraryIds = useLibraryIds()
  return useActivityQuery<{ day: string } & ActivityQuery, ActivityDayDetailResponse>(
    () => {
      const value = toValue(day)
      return value ? { day: value, libraryIds: libraryIds() } : null
    },
    ({ day: value, ...query }, signal) => fetchActivityDay(value, query, signal),
  )
}

export function useActivitySessionPatterns() {
  const libraryIds = useLibraryIds()
  return useActivityQuery<ActivityQuery, ActivitySessionPatternsResponse>(() => ({ libraryIds: libraryIds() }), fetchActivitySessionPatterns)
}

export function useActivityCompletionSpeed(format: MaybeRefOrGetter<string | null>) {
  const libraryIds = useLibraryIds()
  return useActivityQuery<ActivityQuery, ActivityCompletionSpeedResponse>(
    () => ({ libraryIds: libraryIds(), format: toValue(format) }),
    fetchActivityCompletionSpeed,
  )
}

export function useActivityGenreTime() {
  const libraryIds = useLibraryIds()
  return useActivityQuery<ActivityQuery, ActivityGenreTimeResponse>(() => ({ libraryIds: libraryIds() }), fetchActivityGenreTime)
}

export function useActivityPace(format: MaybeRefOrGetter<string | null>, media: MaybeRefOrGetter<ActivityMediaBucket | null>) {
  const libraryIds = useLibraryIds()
  return useActivityQuery<ActivityQuery, ActivityPaceDetailResponse>(
    () => ({ libraryIds: libraryIds(), format: toValue(format), media: toValue(media) }),
    fetchActivityPace,
  )
}
