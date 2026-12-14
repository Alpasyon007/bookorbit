<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronRight, Shapes } from '@lucide/vue'
import AppChart from '@/components/charts/AppChart.vue'
import { formatPercent } from '@/i18n/formatters'
import { useActivityGenreTime } from '../../composables/useActivityStatistics'
import { A, formatActivityDuration, windowLabel } from '../../lib/activity-format'
import ActivityCard from './ActivityCard.vue'
import ActivityStat from './ActivityStat.vue'

const CHART_GENRES = 10
const LIST_AUTHORS = 5
const LIST_BOOKS = 5

const { t } = useI18n()
const { data, status, reload } = useActivityGenreTime()

const isEmpty = computed(() => !data.value?.genres.length)
const description = computed(() =>
  data.value ? `${t(`${A}genreTime.description`)} ${windowLabel(data.value.windowDays, t)}.` : t(`${A}genreTime.description`),
)
const chartGenres = computed(() => (data.value?.genres ?? []).slice(0, CHART_GENRES))
const total = computed(() => data.value?.totalSeconds || 1)

const option = computed(() => {
  const genres = [...chartGenres.value].reverse()
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: Array<{ dataIndex: number }>) => {
        const genre = genres[params[0]?.dataIndex ?? -1]
        if (!genre) return ''
        return `${genre.genre}<br/><strong>${formatActivityDuration(genre.totalSeconds, t)}</strong> · ${formatPercent(genre.totalSeconds / total.value)}`
      },
    },
    grid: { left: 4, right: 16, top: 4, bottom: 4, containLabel: true },
    xAxis: { type: 'value', axisLabel: { fontSize: 11, formatter: (value: number) => `${Math.round(value / 3600)}h` } },
    yAxis: {
      type: 'category',
      data: genres.map((genre) => genre.genre),
      axisTick: { show: false },
      axisLabel: { fontSize: 11, width: 120, overflow: 'truncate' },
    },
    series: [{ type: 'bar', data: genres.map((genre) => genre.totalSeconds), barMaxWidth: 18, itemStyle: { borderRadius: [0, 4, 4, 0] } }],
  }
})

function handleRetry(): void {
  void reload()
}
</script>

<template>
  <ActivityCard
    :title="t(`${A}tabs.genreTime`)"
    :description
    :icon="Shapes"
    :status
    :empty="isEmpty"
    :empty-title="t(`${A}genreTime.empty`)"
    @retry="handleRetry"
  >
    <div v-if="data" class="flex flex-col gap-4">
      <dl class="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <ActivityStat :label="t(`${A}stats.totalTime`)" :value="formatActivityDuration(data.totalSeconds, t)" />
        <ActivityStat :label="t(`${A}genreTime.stats.genres`)" :value="String(data.genres.length)" />
      </dl>
      <div class="grid gap-4 lg:grid-cols-2">
        <figure class="flex flex-col gap-1">
          <figcaption class="text-xs font-medium text-muted-foreground">{{ t(`${A}genreTime.chart`) }}</figcaption>
          <div class="h-72"><AppChart :option autoresize class="size-full" /></div>
        </figure>
        <div class="flex min-w-0 flex-col gap-1">
          <h3 class="text-xs font-medium text-muted-foreground">{{ t(`${A}genreTime.breakdown`) }}</h3>
          <ul class="flex max-h-80 flex-col gap-1 overflow-y-auto pr-1">
            <li v-for="genre in data.genres" :key="genre.genre">
              <details class="group rounded-md border">
                <summary class="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
                  <ChevronRight
                    class="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                  <span class="min-w-0 flex-1 truncate font-medium text-foreground">{{ genre.genre }}</span>
                  <span class="shrink-0 text-xs text-muted-foreground tabular-nums">{{ formatActivityDuration(genre.totalSeconds, t) }}</span>
                </summary>
                <ul class="flex flex-col gap-2 border-t px-3 py-2">
                  <li v-for="author in genre.authors.slice(0, LIST_AUTHORS)" :key="author.author ?? ''" class="flex flex-col gap-1">
                    <div class="flex items-center gap-2 text-xs">
                      <span class="min-w-0 flex-1 truncate font-medium text-foreground">{{ author.author || t(`${A}genreTime.unknownAuthor`) }}</span>
                      <span class="shrink-0 text-muted-foreground tabular-nums">{{ formatActivityDuration(author.totalSeconds, t) }}</span>
                    </div>
                    <ul class="flex flex-col gap-0.5 ps-3">
                      <li v-for="book in author.books.slice(0, LIST_BOOKS)" :key="book.bookId" class="flex items-center gap-2 text-xs">
                        <RouterLink
                          :to="{ name: 'book-detail', params: { bookId: book.bookId } }"
                          class="min-w-0 flex-1 truncate text-muted-foreground hover:text-foreground hover:underline"
                        >
                          {{ book.title || t(`${A}day.untitled`) }}
                        </RouterLink>
                        <span class="shrink-0 text-muted-foreground tabular-nums">{{ formatActivityDuration(book.totalSeconds, t) }}</span>
                      </li>
                      <li v-if="author.books.length > LIST_BOOKS" class="text-xs text-muted-foreground">
                        {{ t(`${A}genreTime.more`, { count: author.books.length - LIST_BOOKS }) }}
                      </li>
                    </ul>
                  </li>
                  <li v-if="genre.authors.length > LIST_AUTHORS" class="text-xs text-muted-foreground">
                    {{ t(`${A}genreTime.more`, { count: genre.authors.length - LIST_AUTHORS }) }}
                  </li>
                </ul>
              </details>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </ActivityCard>
</template>
