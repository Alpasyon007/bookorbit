import { markRaw, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import type { StoryGuideContentMissing, StoryGuidePayloadV1 } from '@bookorbit/types'

import { errorMessage } from '@/lib/api-json'
import { getStoryGuideContent, type StoryGuideContentFetch } from '../api/story-guide-content.api'
import { BoundedCache } from '../reader/lib/record-sync'

export type StoryGuideContentState = 'idle' | 'loading' | 'ready' | 'missing' | 'error'

interface HeldContent {
  etag: string | null
  payload: StoryGuidePayloadV1
}

/** A guide can be megabytes, so only the files read last are kept. */
export const STORY_GUIDE_CONTENT_CACHE_SIZE = 3

const cache = new BoundedCache<number, HeldContent>(STORY_GUIDE_CONTENT_CACHE_SIZE)

/** For tests: forgets every held guide. */
export function clearStoryGuideContentCache(): void {
  cache.clear()
}

/**
 * A book file's story guide, read whenever `active` turns on or the file changes. A guide held
 * from an earlier read shows at once and is checked with its ETag, so an unchanged one costs a
 * `304`; a failed check keeps showing it.
 */
export function useStoryGuideContent(fileId: MaybeRefOrGetter<number>, active: MaybeRefOrGetter<boolean>) {
  const state = ref<StoryGuideContentState>('idle')
  const payload = shallowRef<StoryGuidePayloadV1 | null>(null)
  const missingReason = ref<StoryGuideContentMissing['reason'] | null>(null)
  const error = ref<string | null>(null)
  let generation = 0

  function apply(id: number, result: StoryGuideContentFetch, held: HeldContent | undefined): void {
    if (result.kind === 'fresh') {
      const raw = markRaw(result.payload)
      cache.set(id, { etag: result.etag, payload: raw })
      payload.value = raw
      missingReason.value = null
      state.value = 'ready'
      return
    }
    if (result.kind === 'not-modified' && held) {
      state.value = 'ready'
      return
    }
    cache.delete(id)
    payload.value = null
    missingReason.value = result.kind === 'missing' ? result.reason : 'none'
    state.value = 'missing'
  }

  async function load(): Promise<void> {
    const id = toValue(fileId)
    const run = ++generation
    const held = cache.get(id)
    error.value = null
    if (held) {
      payload.value = held.payload
      state.value = 'ready'
    } else {
      payload.value = null
      state.value = 'loading'
    }
    try {
      const result = await getStoryGuideContent(id, held?.etag ?? null)
      if (run === generation) apply(id, result, held)
    } catch (reason) {
      if (run !== generation || held) return
      error.value = errorMessage(reason, 'bookorbitpp.storyGuideReader.failed.load')
      state.value = 'error'
    }
  }

  watch(
    () => [toValue(fileId), toValue(active)] as const,
    ([, on]) => {
      if (on) void load()
    },
    { immediate: true },
  )

  return { state, payload, missingReason, error, reload: load }
}
