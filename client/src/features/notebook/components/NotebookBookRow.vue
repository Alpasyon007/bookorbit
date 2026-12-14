<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { Bookmark, ChevronRight, Highlighter, NotebookPen, Star } from '@lucide/vue'
import type { NotebookBookRow } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'
import { relativeTimestamp } from '@/lib/relative-time'
import AnnotationBookThumb from '@/features/annotations/components/AnnotationBookThumb.vue'
import { useAnnotationColorNames } from '@/features/annotations/composables/useAnnotationColorNames'
import { notebookEntryExcerpt } from '../lib/notebook-entry'
import { notebookBookLocation } from '../lib/notebook-routes'

const props = defineProps<{ row: NotebookBookRow; first?: boolean }>()

const { t } = useI18n()
const colorNames = useAnnotationColorNames()

const title = computed(() => props.row.book.title ?? t('bookorbitpp.notebook.entry.unknownBook'))
const link = computed(() => notebookBookLocation(props.row.book.id))
const excerpt = computed(() => (props.row.latest ? notebookEntryExcerpt(props.row.latest) : null))
const lastActivity = computed(() => relativeTimestamp(props.row.lastActivityAt))
const colorTotal = computed(() =>
  Math.max(
    1,
    props.row.colors.reduce((sum, entry) => sum + entry.count, 0),
  ),
)

const counts = computed(() =>
  [
    { key: 'highlights', icon: Highlighter, value: props.row.highlights },
    { key: 'journal', icon: NotebookPen, value: props.row.journal },
    { key: 'bookmarks', icon: Bookmark, value: props.row.bookmarks },
  ].filter((count) => count.value > 0),
)

function colorTitle(hex: string, count: number): string {
  return `${colorNames.displayName(hex, t)}: ${formatNumber(count)}`
}
</script>

<template>
  <RouterLink
    :to="link"
    class="group grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-start gap-3 px-1 py-3 transition-colors hover:bg-muted/40 sm:grid-cols-[3rem_minmax(0,1fr)_auto] sm:px-2"
    :class="first ? '' : 'border-t border-border/50'"
    data-testid="notebook-book-row"
  >
    <AnnotationBookThumb :book-id="row.book.id" :title="title" class="h-[66px] w-11 sm:h-[72px] sm:w-12" />
    <div class="min-w-0">
      <p class="line-clamp-2 text-sm font-semibold leading-snug text-foreground group-hover:text-primary">{{ title }}</p>
      <p v-if="row.book.author" class="truncate text-xs text-muted-foreground">{{ row.book.author }}</p>
      <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
        <span
          v-for="count in counts"
          :key="count.key"
          class="inline-flex items-center gap-1"
          :title="t(`bookorbitpp.notebook.counts.${count.key}`, { count: count.value })"
        >
          <component :is="count.icon" :size="12" aria-hidden="true" />
          <span class="sr-only">{{ t(`bookorbitpp.notebook.counts.${count.key}`, { count: count.value }) }}</span>
          <span aria-hidden="true" class="tabular-nums">{{ formatNumber(count.value) }}</span>
        </span>
        <span v-if="row.hasReview" class="inline-flex items-center gap-1">
          <Star :size="12" aria-hidden="true" />
          {{ t('bookorbitpp.notebook.books.reviewed') }}
        </span>
        <span>{{ t('bookorbitpp.notebook.books.lastActivity', { when: lastActivity }) }}</span>
      </div>
      <div v-if="row.colors.length > 0" class="mt-2 flex h-1 max-w-56 overflow-hidden rounded-full bg-muted">
        <span
          v-for="entry in row.colors"
          :key="entry.color"
          class="h-full"
          :title="colorTitle(entry.color, entry.count)"
          :style="{ width: `${(entry.count / colorTotal) * 100}%`, backgroundColor: entry.color }"
        />
      </div>
      <p v-if="excerpt" class="mt-2 line-clamp-2 text-[13px] italic leading-relaxed text-muted-foreground">{{ excerpt }}</p>
    </div>
    <ChevronRight :size="16" class="mt-1 text-muted-foreground group-hover:text-primary rtl:rotate-180" aria-hidden="true" />
  </RouterLink>
</template>
