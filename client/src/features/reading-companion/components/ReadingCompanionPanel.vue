<script setup lang="ts">
import { ref, useSlots } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaQuery } from '@vueuse/core'

import ReaderBottomSheet, { type ReaderSheetSnap } from '@/features/reader/shared/components/ReaderBottomSheet.vue'

import type { ReadingCompanion } from '../composables/useReadingCompanion'
import ReadingCompanionContent from './ReadingCompanionContent.vue'

/**
 * The reading companion in the reader: a side sheet beside the text on wide screens, which leaves
 * the page usable so a selection can feed "Who is this?", and a bottom sheet on phones.
 *
 * A second panel, such as the story guide, mounts through the `story-guide` slot and gets its own
 * tab next to the companion:
 *
 *   <ReadingCompanionPanel :companion="companion">
 *     <template #story-guide><StoryGuidePanel :file-id="fileId" /></template>
 *   </ReadingCompanionPanel>
 */
const props = defineProps<{ companion: ReadingCompanion }>()

defineSlots<{ 'story-guide'?: () => unknown }>()

const slots = useSlots()
const { t } = useI18n()
const isCompact = useMediaQuery('(max-width: 639px)')
const snap = ref<ReaderSheetSnap>('peek')

function handleOpenChange(open: boolean) {
  if (!open) props.companion.close()
}

function handleSnap(value: ReaderSheetSnap) {
  snap.value = value
}

function handleClose() {
  props.companion.close()
}
</script>

<template>
  <ReaderBottomSheet
    v-if="isCompact"
    :open="companion.open.value"
    :label="t('bookorbitpp.readingCompanion.title')"
    :snap="snap"
    @update:open="handleOpenChange"
    @update:snap="handleSnap"
  >
    <ReadingCompanionContent :companion="companion">
      <template v-if="slots['story-guide']" #story-guide>
        <slot name="story-guide" />
      </template>
    </ReadingCompanionContent>
  </ReaderBottomSheet>

  <Transition v-else name="companion-slide">
    <aside
      v-if="companion.open.value"
      class="fixed inset-y-0 end-0 z-50 flex w-[22.5rem] max-w-[calc(100vw-2rem)] flex-col border-s border-border bg-card pt-(--app-safe-top) pb-(--app-safe-bottom) text-card-foreground shadow-2xl"
      :aria-label="t('bookorbitpp.readingCompanion.title')"
    >
      <ReadingCompanionContent :companion="companion" show-close @close="handleClose">
        <template v-if="slots['story-guide']" #story-guide>
          <slot name="story-guide" />
        </template>
      </ReadingCompanionContent>
    </aside>
  </Transition>
</template>

<style scoped>
.companion-slide-enter-active,
.companion-slide-leave-active {
  transition: transform 0.25s ease;
}
.companion-slide-enter-from,
.companion-slide-leave-to {
  transform: translateX(100%);
}
[dir='rtl'] .companion-slide-enter-from,
[dir='rtl'] .companion-slide-leave-to {
  transform: translateX(-100%);
}
@media (prefers-reduced-motion: reduce) {
  .companion-slide-enter-active,
  .companion-slide-leave-active {
    transition: none;
  }
}
</style>
