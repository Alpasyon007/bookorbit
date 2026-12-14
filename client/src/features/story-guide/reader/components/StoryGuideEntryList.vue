<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'

import StoryGuideEntryRow from './StoryGuideEntryRow.vue'
import { useIncrementalList } from '../composables/useIncrementalList'
import type { RevealedEntry } from '../lib/story-guide-reveal'

const props = defineProps<{
  entries: readonly RevealedEntry[]
  hidden: readonly RevealedEntry[]
  showHidden: boolean
  emptyText: string
  /** Changes when the list is a different one, which starts it over from the top. */
  listKey: string
}>()

const emit = defineEmits<{
  select: [key: string]
  'update:showHidden': [show: boolean]
}>()

const { t } = useI18n()

const { visible, hasMore, more, sentinel } = useIncrementalList(
  toRef(props, 'entries'),
  computed(() => props.listKey),
)

function handleSelect(key: string) {
  emit('select', key)
}

function toggleHidden() {
  emit('update:showHidden', !props.showHidden)
}
</script>

<template>
  <div>
    <p v-if="!props.entries.length" class="px-4 py-8 text-center text-sm text-muted-foreground">{{ props.emptyText }}</p>
    <ul v-else class="divide-y divide-border">
      <li v-for="entry in visible" :key="entry.key">
        <StoryGuideEntryRow :entry="entry" @select="handleSelect" />
      </li>
    </ul>
    <div v-if="hasMore" ref="sentinel" class="flex justify-center px-4 py-3">
      <button type="button" class="text-sm font-medium text-primary hover:underline" @click="more">
        {{ t('bookorbitpp.storyGuideReader.list.showMore') }}
      </button>
    </div>

    <div v-if="props.hidden.length" class="border-t border-border">
      <button
        type="button"
        class="flex w-full items-center justify-between px-4 py-2.5 text-start text-xs text-muted-foreground hover:bg-muted"
        :aria-expanded="props.showHidden"
        @click="toggleHidden"
      >
        <span>{{ t('bookorbitpp.storyGuideReader.list.hiddenCount', { count: props.hidden.length }) }}</span>
        <span class="font-medium text-primary">
          {{ props.showHidden ? t('bookorbitpp.storyGuideReader.list.hideHidden') : t('bookorbitpp.storyGuideReader.list.showHidden') }}
        </span>
      </button>
      <ul v-if="props.showHidden" class="divide-y divide-border">
        <li v-for="entry in props.hidden" :key="entry.key">
          <StoryGuideEntryRow :entry="entry" muted @select="handleSelect" />
        </li>
      </ul>
    </div>
  </div>
</template>
