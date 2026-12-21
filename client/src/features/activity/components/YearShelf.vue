<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import type { FinishedBook } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'
import { hueColor } from '@/features/statistics/shared/composables/useStatisticsColors'
import { formatShortDay } from '@/features/statistics/shared/lib/format'
import { pagesFinished, shelfSpines, type ShelfSpine } from '../lib/year-shelf'

/** The year's finished books as spines on as many boards as they need. `books` come newest first. */
const props = defineProps<{ year: number; books: readonly FinishedBook[]; count: number }>()

const SHOWN = 48
const { t } = useI18n()
const showAll = ref(false)
const openKey = ref<string | null>(null)

const shown = computed(() => (showAll.value ? props.books : props.books.slice(0, SHOWN)))
const spines = computed(() => shelfSpines(shown.value, t('book.untitled')))
const pages = computed(() => pagesFinished(props.books))
const open = computed(() => spines.value.find((spine) => spine.key === openKey.value) ?? null)

watch(
  () => props.books,
  () => {
    showAll.value = false
    openKey.value = null
  },
)

function spineStyle(spine: ShelfSpine): Record<string, string> {
  const color = hueColor(spine.hue)
  return {
    width: `${spine.width}px`,
    height: `${spine.height}px`,
    backgroundColor: `color-mix(in oklch, ${color} 34%, var(--card))`,
    borderColor: `color-mix(in oklch, ${color} 55%, transparent)`,
  }
}

function toggle(spine: ShelfSpine) {
  openKey.value = openKey.value === spine.key ? null : spine.key
}

function handleShowAll() {
  showAll.value = true
}
</script>

<template>
  <section :aria-label="t('bookorbitpp.activity.shelf.title', { year: String(year) })">
    <div class="flex items-baseline justify-between gap-3">
      <h2 class="text-lg font-semibold text-foreground">{{ t('bookorbitpp.activity.shelf.title', { year: String(year) }) }}</h2>
      <p v-if="pages !== null" class="shrink-0 text-xs text-muted-foreground tabular-nums">
        {{ t('bookorbitpp.activity.shelf.pages', { count: formatNumber(pages) }) }}
      </p>
    </div>

    <p v-if="books.length === 0" class="mt-3 rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
      {{ t('bookorbitpp.activity.shelf.empty') }}
    </p>
    <template v-else>
      <ul class="mt-3 flex flex-wrap items-end gap-y-3" data-testid="year-shelf">
        <!-- Each spine carries its piece of the board, so every row stands on one whatever its width. -->
        <li v-for="spine in spines" :key="spine.key" class="flex h-[126px] items-end border-b-[3px] border-border pe-[2px]">
          <button
            type="button"
            class="relative overflow-hidden rounded-t-[3px] border transition-transform focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
            :class="spine.key === openKey ? '-translate-y-1.5' : ''"
            :style="spineStyle(spine)"
            :aria-label="spine.title"
            :aria-pressed="spine.key === openKey"
            @click="toggle(spine)"
          >
            <span
              class="absolute inset-0 flex items-center justify-center overflow-hidden px-0.5 py-2 text-[9.5px] leading-tight font-medium text-foreground [writing-mode:vertical-rl]"
              aria-hidden="true"
            >
              <span class="max-h-full truncate">{{ spine.title }}</span>
            </span>
          </button>
        </li>
      </ul>

      <div v-if="open" class="mt-3 flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5" data-testid="year-shelf-book">
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium text-foreground">{{ open.title }}</p>
          <p class="text-xs text-muted-foreground">
            {{ t('bookorbitpp.activity.shelf.finishedOn', { date: formatShortDay(open.book.endedOn) }) }}
            <template v-if="open.book.pageCount">
              · {{ t('bookorbitpp.activity.shelf.pages', { count: formatNumber(open.book.pageCount) }) }}</template
            >
          </p>
        </div>
        <RouterLink
          v-if="open.book.bookId !== null"
          :to="{ name: 'book-detail', params: { bookId: open.book.bookId } }"
          class="inline-flex h-9 shrink-0 items-center rounded-md border border-border px-3 text-sm font-medium text-foreground hover:bg-accent"
        >
          {{ t('bookorbitpp.activity.shelf.open') }}
        </RouterLink>
      </div>

      <button v-if="shown.length < books.length" type="button" class="mt-2 h-10 w-full text-sm font-medium text-primary" @click="handleShowAll">
        {{ t('bookorbitpp.activity.shelf.showAll', { count: count }) }}
      </button>
    </template>
  </section>
</template>
