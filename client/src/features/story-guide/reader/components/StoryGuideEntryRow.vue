<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BadgeCheck, ChevronRight, PencilLine } from '@lucide/vue'
import { STORY_GUIDE_ENTITY_KINDS } from '@bookorbit/types'

import type { RevealedEntry } from '../lib/story-guide-reveal'

const props = defineProps<{
  entry: RevealedEntry
  muted?: boolean
}>()

const emit = defineEmits<{ select: [key: string] }>()

const { t } = useI18n()

/** The kind is worth a label only where the list alone does not say it. */
const kindLabel = computed(() => {
  const { kind, tab } = props.entry
  if ((tab === 'person' && kind === 'character') || (tab === 'place' && kind === 'place')) return null
  const known = (STORY_GUIDE_ENTITY_KINDS as readonly string[]).includes(kind)
  return t(`bookorbitpp.storyGuideReader.kinds.${known ? kind : 'unknown'}`)
})

function handleClick() {
  emit('select', props.entry.key)
}
</script>

<template>
  <button
    type="button"
    class="flex w-full items-start gap-3 px-4 py-2.5 text-start transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
    :class="props.muted ? 'opacity-70' : ''"
    @click="handleClick"
  >
    <span class="min-w-0 flex-1">
      <span class="flex items-center gap-1.5">
        <span class="truncate text-sm font-medium text-foreground">{{ props.entry.name }}</span>
        <PencilLine
          v-if="props.entry.edited"
          :size="12"
          class="shrink-0 text-muted-foreground"
          :aria-label="t('bookorbitpp.storyGuideReader.list.edited')"
        />
        <BadgeCheck
          v-if="props.entry.fixed"
          :size="12"
          class="shrink-0 text-muted-foreground"
          :aria-label="t('bookorbitpp.storyGuideReader.list.corrected')"
        />
        <span v-if="kindLabel" class="ms-auto shrink-0 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{{ kindLabel }}</span>
      </span>
      <span v-if="props.entry.line" class="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{{ props.entry.line.text }}</span>
    </span>
    <ChevronRight :size="16" class="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
  </button>
</template>
