<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookOpen, Highlighter, ScanBarcode } from '@lucide/vue'
import type { VisualMatch } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import BookCoverImage from '@/features/book/components/BookCoverImage.vue'
import { formatList, formatPercent } from '@/i18n/formatters'
import { bookDetailRoute } from '../lib/scanRoutes'

/** `number` ties the row to its marker on a shelf photo. */
const props = defineProps<{ match: VisualMatch; number?: number }>()

const { t } = useI18n()

const book = computed(() => props.match.book)
const title = computed(() => book.value.title ?? t('bookorbitpp.cameraScan.match.untitled'))
const authors = computed(() => formatList(book.value.authors))
const detailRoute = computed(() => bookDetailRoute(book.value.id))
</script>

<template>
  <li class="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
    <span
      v-if="number !== undefined"
      class="grid size-6 shrink-0 place-items-center rounded-full bg-success text-xs font-bold text-success-foreground tabular-nums"
      aria-hidden="true"
    >
      {{ number }}
    </span>
    <div class="h-16 w-11 shrink-0 overflow-hidden rounded-md bg-muted">
      <BookCoverImage v-if="book.hasCover" :book-id="book.id" :version="book.coverVersion" class="size-full object-cover" />
    </div>
    <div class="min-w-0 flex-1">
      <p class="truncate text-sm font-semibold text-foreground">{{ title }}</p>
      <p v-if="authors" class="truncate text-xs text-muted-foreground">{{ authors }}</p>
      <p class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        <span v-if="match.matchedBy === 'isbn'" class="inline-flex items-center gap-1">
          <ScanBarcode :size="12" aria-hidden="true" />
          {{ t('bookorbitpp.cameraScan.match.byIsbn') }}
        </span>
        <span v-else>{{ t('bookorbitpp.cameraScan.match.confidence', { percent: formatPercent(match.confidence) }) }}</span>
        <span v-if="match.highlightCount > 0" class="inline-flex items-center gap-1">
          <Highlighter :size="12" aria-hidden="true" />
          {{ t('bookorbitpp.cameraScan.match.highlights', { count: match.highlightCount }) }}
        </span>
      </p>
    </div>
    <Button size="sm" variant="outline" as-child>
      <RouterLink :to="detailRoute">
        <BookOpen aria-hidden="true" />
        {{ t('bookorbitpp.cameraScan.match.open') }}
      </RouterLink>
    </Button>
  </li>
</template>
