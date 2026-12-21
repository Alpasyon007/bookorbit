<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookUser, Waypoints } from '@lucide/vue'
import { api } from '@/lib/api'
import StoryGuideReaderPanel from '../StoryGuideReaderPanel.vue'
import type { StoryGuidePanelView } from '../lib/story-guide-panel-view'
import type { StoryGuideReaderLocation } from '../lib/story-guide-position'
import { sectionIndexFromCfi } from '../lib/cfi-section'

/**
 * Opens a book's story guide from its page, limited to where the reader's saved place is, as the
 * reader's own guide button does from inside the book.
 */
const props = defineProps<{ bookId: number; fileId: number }>()

interface SavedProgress {
  fileId: number
  percentage: number | null
  text?: { cfi?: string | null } | null
}

const { t } = useI18n()
const open = ref(false)
const loading = ref(false)
const view = ref<StoryGuidePanelView>('guide')
const location = shallowRef<StoryGuideReaderLocation | null>(null)
const progress = ref<number | null>(null)

async function readSavedPlace(): Promise<SavedProgress | null> {
  try {
    const response = await api(`/api/v1/reading-progress?bookId=${props.bookId}`)
    if (!response.ok) return null
    const body = (await response.json()) as { items?: SavedProgress[] }
    return body.items?.find((item) => item.fileId === props.fileId) ?? null
  } catch {
    return null
  }
}

async function openAt(next: StoryGuidePanelView) {
  if (loading.value) return
  view.value = next
  loading.value = true
  const saved = await readSavedPlace()
  loading.value = false
  location.value = { index: sectionIndexFromCfi(saved?.text?.cfi) ?? 0 }
  progress.value = typeof saved?.percentage === 'number' ? saved.percentage / 100 : null
  open.value = true
}

function handleOpen() {
  void openAt('guide')
}

function handleOpenConstellation() {
  void openAt('constellation')
}
</script>

<template>
  <div class="mt-2 flex flex-wrap gap-2">
    <button
      type="button"
      class="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-60"
      :disabled="loading"
      data-testid="story-guide-open"
      @click="handleOpen"
    >
      <BookUser :size="16" aria-hidden="true" />
      {{ t('bookorbitpp.storyGuideReader.openFromBook') }}
    </button>
    <button
      type="button"
      class="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-60"
      :disabled="loading"
      data-testid="constellation-open"
      @click="handleOpenConstellation"
    >
      <Waypoints :size="16" aria-hidden="true" />
      {{ t('bookorbitpp.constellation.title') }}
    </button>
  </div>
  <StoryGuideReaderPanel
    v-if="open"
    v-model:open="open"
    :book-id="bookId"
    :file-id="fileId"
    :location="location"
    :progress="progress"
    :start-view="view"
  />
</template>
