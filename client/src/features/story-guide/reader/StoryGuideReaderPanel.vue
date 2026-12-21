<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaQuery } from '@vueuse/core'

import { Sheet, SheetContent } from '@/components/ui/sheet'
import ReaderBottomSheet, { type ReaderSheetSnap } from '@/features/reader/shared/components/ReaderBottomSheet.vue'
import StoryGuideReaderBody from './components/StoryGuideReaderBody.vue'
import { useStoryGuideReader } from './composables/useStoryGuideReader'
import type { StoryGuidePanelView } from './lib/story-guide-panel-view'
import type { StoryGuideReaderLocation } from './lib/story-guide-position'

/**
 * The story guide inside the reader: a side sheet on wide screens, a bottom sheet on phones. It
 * shows only what the reader has reached at `location`, and reads nothing while closed.
 *
 * - `bookId`, `fileId`: the book and the file being read. A guide exists only for EPUB (KEPUB),
 *   MOBI, AZW3 and AZW files; any other file shows the "no guide" state.
 * - `location`: the reader's last foliate `relocate` detail, as is (`section.current` and `range`
 *   are what it reads). Null before the first page is placed.
 * - `progress`: reading progress from 0 to 1, stored with the reader's own edits.
 * - `startView`: what it opens on, the guide itself or its constellations.
 * - `v-model:open`: whether the panel is shown.
 */
const props = withDefaults(
  defineProps<{
    bookId: number
    fileId: number
    location: StoryGuideReaderLocation | null
    progress?: number | null
    startView?: StoryGuidePanelView
  }>(),
  { progress: null, startView: 'guide' },
)

const open = defineModel<boolean>('open', { required: true })

const { t } = useI18n()
const isWide = useMediaQuery('(min-width: 768px)')
const snap = ref<ReaderSheetSnap>('full')

const reader = useStoryGuideReader({
  bookId: () => props.bookId,
  fileId: () => props.fileId,
  open: () => open.value,
  location: () => props.location,
  progress: () => props.progress,
})

function setOpen(value: boolean) {
  open.value = value
}

function setSnap(value: ReaderSheetSnap) {
  snap.value = value
}

function handleClose() {
  open.value = false
}
</script>

<template>
  <Sheet v-if="isWide" :open="open" @update:open="setOpen">
    <SheetContent
      side="right"
      hide-close
      class="w-full gap-0 border-border bg-card p-0 sm:max-w-md"
      :aria-label="t('bookorbitpp.storyGuideReader.title')"
    >
      <StoryGuideReaderBody :reader="reader" :start-view="startView" @close="handleClose" />
    </SheetContent>
  </Sheet>
  <ReaderBottomSheet v-else :open="open" :snap="snap" :label="t('bookorbitpp.storyGuideReader.title')" @update:open="setOpen" @update:snap="setSnap">
    <StoryGuideReaderBody :reader="reader" :start-view="startView" @close="handleClose" />
  </ReaderBottomSheet>
</template>
