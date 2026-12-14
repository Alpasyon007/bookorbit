<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'

import { useIncrementalList } from '../composables/useIncrementalList'
import type { RevealedSummary } from '../lib/story-guide-reveal'

const props = defineProps<{
  /** Latest first. */
  summaries: readonly RevealedSummary[]
  emptyText: string
}>()

const { t } = useI18n()

const { visible, hasMore, more, sentinel } = useIncrementalList(
  toRef(props, 'summaries'),
  computed(() => 'story'),
  20,
)

function heading(summary: RevealedSummary): string {
  return summary.title ?? t('bookorbitpp.storyGuideReader.summary.section', { number: summary.number })
}
</script>

<template>
  <div>
    <p v-if="!props.summaries.length" class="px-4 py-8 text-center text-sm text-muted-foreground">{{ props.emptyText }}</p>
    <ol v-else class="divide-y divide-border">
      <li v-for="summary in visible" :key="summary.index" class="px-4 py-3">
        <h3 class="text-xs font-semibold text-muted-foreground">{{ heading(summary) }}</h3>
        <p class="mt-1 whitespace-pre-line text-sm leading-relaxed text-foreground">{{ summary.text }}</p>
      </li>
    </ol>
    <div v-if="hasMore" ref="sentinel" class="flex justify-center px-4 py-3">
      <button type="button" class="text-sm font-medium text-primary hover:underline" @click="more">
        {{ t('bookorbitpp.storyGuideReader.list.showMore') }}
      </button>
    </div>
  </div>
</template>
