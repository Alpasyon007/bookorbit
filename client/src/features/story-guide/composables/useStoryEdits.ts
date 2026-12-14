import { ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import type { StoryEdit } from '@bookorbit/types'

import { errorMessage } from '@/lib/api-json'
import { createUuid } from '@/lib/uuid'
import { listStoryEdits, putStoryEdit } from '../api/story-edits.api'
import { BoundedCache, emptyRecordStore, mergeRecord, pullRecords, type RecordStore } from '../reader/lib/record-sync'

export const STORY_EDITS_CACHE_SIZE = 3
/** 2,000 live edits per book and their tombstones, 200 a page. */
export const STORY_EDITS_MAX_PAGES = 30

const cache = new BoundedCache<number, RecordStore<StoryEdit>>(STORY_EDITS_CACHE_SIZE)

export function clearStoryEditsCache(): void {
  cache.clear()
}

function storeFor(bookId: number): RecordStore<StoryEdit> {
  const held = cache.get(bookId)
  if (held) return held
  const fresh = emptyRecordStore<StoryEdit>()
  cache.set(bookId, fresh)
  return fresh
}

export interface StoryEditDraft {
  /** The edit this replaces; a new one gets a fresh id. */
  id?: string
  kind: string
  data: Record<string, unknown>
  /** Reading progress from 0 to 1 when the edit was made. */
  position: number | null
}

/**
 * This reader's own corrections to a book's story guide, synced across their devices. Read on
 * from the last cursor whenever `active` turns on.
 */
export function useStoryEdits(bookId: MaybeRefOrGetter<number>, active: MaybeRefOrGetter<boolean>) {
  const edits = shallowRef<StoryEdit[]>([])
  const loading = ref(false)
  const saving = ref(false)
  const error = ref<string | null>(null)
  let generation = 0

  function publish(store: RecordStore<StoryEdit>): void {
    edits.value = [...store.records.values()]
  }

  async function load(): Promise<void> {
    const id = toValue(bookId)
    const run = ++generation
    const store = storeFor(id)
    publish(store)
    loading.value = true
    error.value = null
    try {
      await pullRecords(
        store,
        async (since) => {
          const page = await listStoryEdits(id, since)
          return { records: page.edits, cursor: page.cursor, hasMore: page.hasMore }
        },
        STORY_EDITS_MAX_PAGES,
      )
      if (run === generation) publish(store)
    } catch (reason) {
      if (run === generation) error.value = errorMessage(reason, 'bookorbitpp.storyGuideReader.failed.edits')
    } finally {
      if (run === generation) loading.value = false
    }
  }

  async function write(id: string, edit: Omit<StoryEdit, 'id'>): Promise<StoryEdit> {
    const bookIdValue = toValue(bookId)
    saving.value = true
    try {
      const stored = await putStoryEdit(bookIdValue, id, edit)
      const store = storeFor(bookIdValue)
      mergeRecord(store, stored)
      if (bookIdValue === toValue(bookId)) publish(store)
      return stored
    } finally {
      saving.value = false
    }
  }

  /** Throws a localized error the caller shows. */
  function save(draft: StoryEditDraft): Promise<StoryEdit> {
    return write(draft.id ?? createUuid(), {
      kind: draft.kind,
      data: draft.data,
      position: draft.position,
      updatedAt: new Date().toISOString(),
      deleted: false,
    })
  }

  function remove(edit: StoryEdit): Promise<StoryEdit> {
    return write(edit.id, { kind: edit.kind, data: edit.data, position: edit.position, updatedAt: new Date().toISOString(), deleted: true })
  }

  watch(
    () => [toValue(bookId), toValue(active)] as const,
    ([, on]) => {
      if (on) void load()
    },
    { immediate: true },
  )

  return { edits, loading, saving, error, load, save, remove }
}
