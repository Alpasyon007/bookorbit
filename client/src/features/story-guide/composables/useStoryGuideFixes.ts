import { ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import {
  STORY_GUIDE_FIX_KINDS,
  type PutStoryGuideFixRequest,
  type StoryGuideFix,
  type StoryGuideFixKind,
  type StoryGuideFixesPage,
} from '@bookorbit/types'

import { errorMessage } from '@/lib/api-json'
import { createUuid } from '@/lib/uuid'
import { listStoryGuideFixes, putStoryGuideFix } from '../api/story-guide-content.api'
import { BoundedCache, emptyRecordStore, mergeRecord, pullRecords, type RecordStore } from '../reader/lib/record-sync'

interface HeldFixes {
  store: RecordStore<StoryGuideFix>
  orphans: string[]
  rematched: Record<string, string>
}

export const STORY_GUIDE_FIXES_CACHE_SIZE = 3
/** 2,000 live fixes and their tombstones, 200 a page. */
export const STORY_GUIDE_FIXES_MAX_PAGES = 30

const cache = new BoundedCache<number, HeldFixes>(STORY_GUIDE_FIXES_CACHE_SIZE)

export function clearStoryGuideFixesCache(): void {
  cache.clear()
}

export function isKnownFixKind(kind: string): kind is StoryGuideFixKind {
  return (STORY_GUIDE_FIX_KINDS as readonly string[]).includes(kind)
}

function heldFor(fileId: number): HeldFixes {
  const held = cache.get(fileId)
  if (held) return held
  const fresh: HeldFixes = { store: emptyRecordStore(), orphans: [], rematched: {} }
  cache.set(fileId, fresh)
  return fresh
}

/**
 * The shared fixes to a book file's story guide, for people who may make them. Read on from the
 * last cursor whenever `active` turns on; a write merges what the server stored.
 */
export function useStoryGuideFixes(fileId: MaybeRefOrGetter<number>, active: MaybeRefOrGetter<boolean>) {
  const fixes = shallowRef<StoryGuideFix[]>([])
  const orphans = shallowRef<ReadonlySet<string>>(new Set())
  /** For a fix that found its target by former names: the key it applies to now. */
  const rematched = shallowRef<Readonly<Record<string, string>>>({})
  const loading = ref(false)
  const saving = ref(false)
  const error = ref<string | null>(null)
  let generation = 0

  function publish(held: HeldFixes): void {
    fixes.value = [...held.store.records.values()]
    orphans.value = new Set(held.orphans)
    rematched.value = held.rematched
  }

  async function load(): Promise<void> {
    const id = toValue(fileId)
    const run = ++generation
    const held = heldFor(id)
    publish(held)
    loading.value = true
    error.value = null
    try {
      let last: StoryGuideFixesPage | null = null
      await pullRecords(
        held.store,
        async (since) => {
          const page = await listStoryGuideFixes(id, since)
          last = page
          return { records: page.fixes, cursor: page.cursor, hasMore: page.hasMore }
        },
        STORY_GUIDE_FIXES_MAX_PAGES,
      )
      const matching = last as StoryGuideFixesPage | null
      if (matching) {
        held.orphans = matching.orphans
        held.rematched = matching.rematched
      }
      if (run === generation) publish(held)
    } catch (reason) {
      if (run === generation) error.value = errorMessage(reason, 'bookorbitpp.storyGuideReader.failed.fixes')
    } finally {
      if (run === generation) loading.value = false
    }
  }

  /** Throws a localized error the caller shows. */
  async function save(request: PutStoryGuideFixRequest, id: string = createUuid()): Promise<StoryGuideFix> {
    const fileIdValue = toValue(fileId)
    saving.value = true
    try {
      const stored = await putStoryGuideFix(fileIdValue, id, request)
      const held = heldFor(fileIdValue)
      mergeRecord(held.store, stored)
      if (fileIdValue === toValue(fileId)) publish(held)
      return stored
    } finally {
      saving.value = false
    }
  }

  function remove(fix: StoryGuideFix): Promise<StoryGuideFix> {
    if (!isKnownFixKind(fix.kind)) return Promise.reject(new Error(errorMessage(null, 'bookorbitpp.storyGuideReader.failed.fix')))
    return save({ kind: fix.kind, target: fix.target, data: fix.data, from: fix.from, updatedAt: new Date().toISOString(), deleted: true }, fix.id)
  }

  watch(
    () => [toValue(fileId), toValue(active)] as const,
    ([, on]) => {
      if (on) void load()
    },
    { immediate: true },
  )

  return { fixes, orphans, rematched, loading, saving, error, load, save, remove }
}
