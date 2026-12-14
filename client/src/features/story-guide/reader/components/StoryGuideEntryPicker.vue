<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, Search } from '@lucide/vue'

import { compareEntryNames, searchGuide } from '../lib/story-guide-browse'
import type { RevealedEntry } from '../lib/story-guide-reveal'

/** Picks another entry the reader has met, by search. */
const props = defineProps<{
  entries: readonly RevealedEntry[]
  /** The entry being fixed, which cannot be picked. */
  exclude: string
  label: string
}>()

const selected = defineModel<string | null>({ required: true })

const PICKER_LIMIT = 30

const { t } = useI18n()
const inputId = useId()
const query = ref('')

const candidates = computed(() => {
  const others = props.entries.filter((entry) => entry.key !== props.exclude)
  const found = query.value.trim() ? searchGuide(others, [], query.value).entries : [...others].sort(compareEntryNames)
  return found.slice(0, PICKER_LIMIT)
})

function pick(key: string) {
  selected.value = key
}
</script>

<template>
  <div class="space-y-2">
    <label :for="inputId" class="block text-sm font-medium text-foreground">{{ props.label }}</label>
    <div class="flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3">
      <Search :size="14" class="shrink-0 text-muted-foreground" aria-hidden="true" />
      <input
        :id="inputId"
        v-model="query"
        type="search"
        autocomplete="off"
        :placeholder="t('bookorbitpp.storyGuideReader.fix.pickEntry')"
        class="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      />
    </div>
    <ul v-if="candidates.length" role="listbox" :aria-label="props.label" class="max-h-48 overflow-y-auto rounded-md border border-border">
      <li v-for="entry in candidates" :key="entry.key" role="option" :aria-selected="selected === entry.key">
        <button
          type="button"
          class="flex w-full items-center gap-2 px-3 py-2 text-start text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
          :class="selected === entry.key ? 'font-semibold text-foreground' : 'text-foreground'"
          @click="pick(entry.key)"
        >
          <span class="min-w-0 flex-1 truncate">{{ entry.name }}</span>
          <Check v-if="selected === entry.key" :size="14" class="shrink-0 text-primary" aria-hidden="true" />
        </button>
      </li>
    </ul>
    <p v-else class="text-sm text-muted-foreground">{{ t('bookorbitpp.storyGuideReader.fix.noMatches') }}</p>
  </div>
</template>
