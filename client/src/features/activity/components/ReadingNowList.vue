<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import type { NightstandBook } from '@bookorbit/types'
import { formatPercent } from '@/i18n/formatters'
import { creditText } from '@/features/series/lib/series-place-label'
import StatisticsCover from '@/features/statistics/shared/components/StatisticsCover.vue'
import { diffDays, formatShortDay, formatSpan, localDay, weekdayName, weekdayOf } from '@/features/statistics/shared/lib/format'

const props = defineProps<{ books: readonly NightstandBook[]; today: string; timezone: string }>()

const { t } = useI18n()

/** Today, the weekday within a week, then the date. */
function lastRead(book: NightstandBook): string {
  const day = localDay(book.lastReadAt, props.timezone)
  const ago = diffDays(day, props.today)
  if (ago <= 0) return t('bookorbitpp.activity.now.today')
  return ago < 7 ? weekdayName(weekdayOf(day)) : formatShortDay(day)
}

const rows = computed(() =>
  props.books.map((book) => ({
    book,
    title: book.title?.trim() || t('book.untitled'),
    credit: creditText(t, book),
    percent: Math.min(100, Math.max(0, book.percentage)),
    last: lastRead(book),
  })),
)
</script>

<template>
  <section :aria-label="t('bookorbitpp.activity.now.title')">
    <h2 class="text-lg font-semibold text-foreground">{{ t('bookorbitpp.activity.now.title') }}</h2>
    <p v-if="rows.length === 0" class="mt-3 rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
      {{ t('bookorbitpp.activity.now.empty') }}
    </p>
    <ul v-else class="mt-2 divide-y divide-border">
      <li v-for="row in rows" :key="row.book.bookId">
        <RouterLink
          :to="{ name: 'book-detail', params: { bookId: row.book.bookId } }"
          class="flex items-center gap-3 py-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span class="w-11 shrink-0">
            <StatisticsCover
              :book-id="row.book.bookId"
              :title="row.book.title"
              :has-cover="row.book.hasCover"
              :cover-version="row.book.coverVersion"
              class="aspect-[2/3] w-11 rounded-[4px]"
            />
          </span>
          <span class="min-w-0 flex-1">
            <span class="flex items-baseline justify-between gap-2">
              <span class="truncate text-sm font-semibold text-foreground">{{ row.title }}</span>
              <span class="shrink-0 text-xs text-muted-foreground">{{ row.last }}</span>
            </span>
            <span v-if="row.credit" class="block truncate text-xs text-muted-foreground">{{ row.credit }}</span>
            <span class="mt-2 block h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <span class="block h-full rounded-full bg-primary" :style="{ width: `${row.percent}%` }" />
            </span>
            <span class="mt-1 flex justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
              <span>{{ formatPercent(row.percent / 100) }}</span>
              <span v-if="row.book.timeLeftSeconds !== null">{{
                t('bookorbitpp.activity.now.timeLeft', { time: formatSpan(row.book.timeLeftSeconds) })
              }}</span>
            </span>
          </span>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>
