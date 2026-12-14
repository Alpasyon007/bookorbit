<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { NotebookOverview } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'
import type { NotebookKindFilter } from '../lib/notebook-entry'

const props = defineProps<{ modelValue: NotebookKindFilter; overview: NotebookOverview | null }>()
const emit = defineEmits<{ 'update:modelValue': [value: NotebookKindFilter] }>()

const { t } = useI18n()

const chips = computed(() => {
  const counts = props.overview
  const list: { value: NotebookKindFilter; count: number | null }[] = [
    { value: 'all', count: counts?.total ?? null },
    { value: 'highlight', count: counts?.highlights ?? null },
    { value: 'journal', count: counts?.journal ?? null },
    { value: 'bookmark', count: counts?.bookmarks ?? null },
    { value: 'review', count: counts?.reviews ?? null },
  ]
  return list.map((chip) => ({ ...chip, label: t(`bookorbitpp.notebook.kinds.${chip.value}`) }))
})

function select(value: NotebookKindFilter) {
  if (value !== props.modelValue) emit('update:modelValue', value)
}
</script>

<template>
  <div class="flex gap-1.5 overflow-x-auto scrollbar-none" role="group" :aria-label="t('bookorbitpp.notebook.kinds.label')">
    <button
      v-for="chip in chips"
      :key="chip.value"
      type="button"
      class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors"
      :class="
        modelValue === chip.value
          ? 'border-primary/50 bg-primary/15 text-foreground'
          : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground'
      "
      :aria-pressed="modelValue === chip.value"
      :data-kind="chip.value"
      @click="select(chip.value)"
    >
      {{ chip.label }}
      <span v-if="chip.count !== null" class="tabular-nums text-muted-foreground">{{ formatNumber(chip.count) }}</span>
    </button>
  </div>
</template>
