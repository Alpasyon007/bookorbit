<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { ArrowRight, Loader2 } from '@lucide/vue'
import {
  READING_STATS_ROLLING_PERIOD,
  type FinishedBooksResponse,
  type NightstandResponse,
  type ReadingCalendarResponse,
  type ReadingYearResponse,
} from '@bookorbit/types'
import { formatNumber, formatPercent } from '@/i18n/formatters'
import ReadingDayDrawer from '@/features/statistics/my-reading/components/ReadingDayDrawer.vue'
import { fetchMyReading, myReadingUrl, useMyReadingQuery } from '@/features/statistics/my-reading/composables/useMyReadingQuery'
import { useReadingDayDrawer } from '@/features/statistics/my-reading/composables/useReadingDayDrawer'
import { useStatisticsConfig } from '@/features/statistics/composables/useStatisticsConfig'
import { formatSpan } from '@/features/statistics/shared/lib/format'
import { YEAR_REVIEW_ROUTE_NAME } from '@/features/year-review/route-names'
import { localeWeekStart, readingNowStats } from '../lib/reading-now-stats'
import ReadingNowList from './ReadingNowList.vue'
import YearDial from './YearDial.vue'
import YearShelf from './YearShelf.vue'

const { t, locale } = useI18n()
const { filters } = useStatisticsConfig()
const { openDay } = useReadingDayDrawer()

const reading = useMyReadingQuery<ReadingYearResponse>('reading-year')
const calendar = useMyReadingQuery<ReadingCalendarResponse>('reading-calendar')
const finished = useMyReadingQuery<FinishedBooksResponse>('finished-books')
const nightstand = useMyReadingQuery<NightstandResponse>('nightstand', { usesPeriod: false })

// The three figures are about now whatever year the dial shows, and the rolling period holds last week in January too.
const recent = shallowRef<ReadingCalendarResponse | null>(null)
const recentUrl = computed(() => myReadingUrl('reading-calendar', { period: READING_STATS_ROLLING_PERIOD, libraryIds: filters.value.libraryIds }))

async function loadRecent() {
  const url = recentUrl.value
  try {
    const next = await fetchMyReading<ReadingCalendarResponse>(url)
    if (url === recentUrl.value) recent.value = next
  } catch {
    // The figures fall back to dashes; the dial says when the server cannot be reached.
  }
}
watch(recentUrl, loadRecent, { immediate: true })

const year = computed(() => reading.data.value)
const shownYear = computed(() => Number(year.value?.period.startDay.slice(0, 4) ?? new Date().getFullYear()))
const failed = computed(() => reading.error.value && !reading.data.value)
const loading = computed(() => !reading.data.value || !calendar.data.value)
const goalReached = computed(() => !!year.value?.goalBooks && year.value.finishedCount >= year.value.goalBooks)
const stats = computed(() =>
  recent.value ? readingNowStats(recent.value.days, recent.value.period.today, localeWeekStart(String(locale.value))) : null,
)
const books = computed(() => finished.data.value?.books ?? [])

const weekNote = computed(() => {
  const change = stats.value?.weekChange
  if (change === null || change === undefined) return t('bookorbitpp.activity.tiles.noLastWeek')
  const percent = `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatPercent(Math.abs(change))}`
  return t('bookorbitpp.activity.tiles.onLastWeek', { percent })
})

const tiles = computed(() => [
  {
    key: 'today',
    label: t('bookorbitpp.activity.tiles.today'),
    value: stats.value ? formatSpan(stats.value.todaySeconds) : '-',
    note: stats.value ? t('bookorbitpp.activity.units.sessions', { count: stats.value.todaySessions }) : '',
  },
  { key: 'week', label: t('bookorbitpp.activity.tiles.week'), value: stats.value ? formatSpan(stats.value.weekSeconds) : '-', note: weekNote.value },
  {
    key: 'streak',
    label: t('bookorbitpp.activity.tiles.streak'),
    value: t('bookorbitpp.activity.units.days', { count: year.value?.currentStreak ?? 0 }),
    note: t('bookorbitpp.activity.tiles.longest', { count: formatNumber(year.value?.longestStreak ?? 0) }),
  },
])

function handleDay(day: string) {
  openDay(day)
}

function handleRetry() {
  void Promise.all([reading.reload(), calendar.reload(), finished.reload(), nightstand.reload(), loadRecent()])
}
</script>

<template>
  <div v-if="failed" class="flex flex-col items-center gap-3 py-16" role="alert">
    <p class="text-sm text-muted-foreground">{{ t('bookorbitpp.activity.error') }}</p>
    <button type="button" class="h-10 px-3 text-sm font-medium text-primary" @click="handleRetry">{{ t('bookorbitpp.activity.retry') }}</button>
  </div>
  <div v-else-if="loading" class="flex justify-center py-24" role="status" :aria-label="t('bookorbitpp.activity.loading')">
    <Loader2 class="size-6 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden="true" />
  </div>
  <div v-else-if="year" class="mx-auto flex w-full max-w-2xl flex-col gap-7 pb-8">
    <YearDial
      :year="shownYear"
      :today="year.period.today"
      :days="calendar.data.value?.days ?? []"
      :finished="books"
      :finished-count="year.finishedCount"
      :goal-books="year.goalBooks"
      :goal-reached="goalReached"
      @day="handleDay"
    />

    <dl class="grid grid-cols-3 divide-x divide-border text-center" data-testid="activity-tiles">
      <div v-for="tile in tiles" :key="tile.key" class="min-w-0 px-1.5">
        <dt class="text-[10.5px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">{{ tile.label }}</dt>
        <dd class="mt-1 text-xl font-bold tracking-tight text-foreground tabular-nums">{{ tile.value }}</dd>
        <dd class="mt-0.5 text-[11px] leading-tight text-balance text-muted-foreground">{{ tile.note }}</dd>
      </div>
    </dl>

    <YearShelf v-if="finished.data.value" :year="shownYear" :books="books" :count="books.length" />
    <ReadingNowList v-if="nightstand.data.value" :books="nightstand.data.value.books" :today="year.period.today" :timezone="year.period.timezone" />

    <nav class="divide-y divide-border rounded-xl border border-border bg-card" :aria-label="t('bookorbitpp.activity.more')">
      <RouterLink
        :to="{ name: 'statistics', query: { tab: 'user' } }"
        class="flex h-12 items-center justify-between gap-3 px-4 text-sm font-medium text-foreground"
      >
        {{ t('bookorbitpp.activity.allStatistics') }}
        <ArrowRight :size="16" class="text-muted-foreground rtl:rotate-180" aria-hidden="true" />
      </RouterLink>
      <RouterLink
        :to="{ name: YEAR_REVIEW_ROUTE_NAME }"
        class="flex h-12 items-center justify-between gap-3 px-4 text-sm font-medium text-foreground"
      >
        {{ t('bookorbitpp.activity.openYearReview') }}
        <ArrowRight :size="16" class="text-muted-foreground rtl:rotate-180" aria-hidden="true" />
      </RouterLink>
    </nav>
    <ReadingDayDrawer />
  </div>
</template>
