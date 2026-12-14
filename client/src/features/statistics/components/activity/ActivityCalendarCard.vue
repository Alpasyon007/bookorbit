<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CalendarDays } from '@lucide/vue'
import type { ActivityCalendarResponse } from '@bookorbit/types'
import AppChart from '@/components/charts/AppChart.vue'
import { Button } from '@/components/ui/button'
import { useChartTokens } from '@/composables/useChartTokens'
import { formatDate, formatNumber } from '@/i18n/formatters'
import { buildHeatmapPalette } from '@/lib/heatmap-palette'
import { formatDayLong, formatMonthName } from '@/features/reading-history/lib/history-format'
import type { ActivityStatus } from '../../composables/useActivityStatistics'
import { ACTIVITY_HEATMAP_BINS, heatmapValues, isDayInYear, summarizeActivityYear } from '../../lib/activity-calendar'
import { A, formatActivityDuration } from '../../lib/activity-format'
import ActivityCard from './ActivityCard.vue'
import ActivityStat from './ActivityStat.vue'

const props = defineProps<{
  year: number
  years: number[]
  today: string
  data: ActivityCalendarResponse | null
  status: ActivityStatus
}>()

const emit = defineEmits<{
  changeYear: [year: number]
  selectDay: [day: string]
  retry: []
}>()

const { t } = useI18n()
const tokens = useChartTokens()
const yearSelectId = useId()
const dayInputId = useId()

const days = computed(() => (props.data?.year === props.year ? props.data.days : []))
const summary = computed(() => summarizeActivityYear(days.value))
const isEmpty = computed(() => summary.value.totalSeconds === 0)
const firstDay = computed(() => `${props.year}-01-01`)
const lastDay = computed(() => (props.today.startsWith(`${props.year}-`) ? props.today : `${props.year}-12-31`))
const pickedDay = ref(lastDay.value)

watch(lastDay, (value) => {
  pickedDay.value = value
})

const pickedDayValid = computed(() => isDayInYear(pickedDay.value, props.year) && pickedDay.value <= lastDay.value)

const option = computed(() => {
  if (isEmpty.value) return {}
  const palette = buildHeatmapPalette({ theme: tokens.value.dark ? 'dark' : 'light', profile: 'github' })
  const [b1, b2, b3] = ACTIVITY_HEATMAP_BINS
  const sessionsByDay = new Map(days.value.map((day) => [day.day, day.sessionsCount]))
  return {
    tooltip: {
      appendToBody: true,
      backgroundColor: palette.tooltipBackground,
      borderColor: palette.tooltipBorder,
      borderWidth: 1,
      textStyle: { color: palette.tooltipText, fontSize: 12 },
      formatter: (params: { value: [string, number] }) => {
        const [day, minutes] = params.value
        const sessions = t(`${A}units.sessions`, { count: sessionsByDay.get(day) ?? 0 })
        return `${formatDayLong(day)}<br/><strong>${formatActivityDuration(minutes * 60, t)}</strong> · ${sessions}`
      },
    },
    visualMap: {
      type: 'piecewise',
      dimension: 1,
      orient: 'horizontal',
      left: 'center',
      top: 0,
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 8,
      textStyle: { color: palette.axisColor, fontSize: 11 },
      pieces: [
        { value: 0, label: t(`${A}calendar.bins.none`), color: palette.scale[0] },
        { gt: 0, lte: b1, label: t(`${A}calendar.bins.upTo`, { minutes: b1 }), color: palette.scale[1] },
        { gt: b1, lte: b2, label: t(`${A}calendar.bins.range`, { from: b1, to: b2 }), color: palette.scale[2] },
        { gt: b2, lte: b3, label: t(`${A}calendar.bins.range`, { from: b2, to: b3 }), color: palette.scale[3] },
        { gt: b3, label: t(`${A}calendar.bins.over`, { minutes: b3 }), color: palette.scale[4] },
      ],
    },
    calendar: {
      top: 56,
      left: 30,
      right: 8,
      bottom: 4,
      cellSize: ['auto', 13],
      range: String(props.year),
      yearLabel: { show: false },
      splitLine: { show: false },
      monthLabel: {
        fontSize: 11,
        color: palette.axisColor,
        nameMap: Array.from({ length: 12 }, (_, index) => formatMonthName(index + 1, 'short')),
      },
      dayLabel: {
        firstDay: 0,
        fontSize: 10,
        color: palette.axisColor,
        nameMap: Array.from({ length: 7 }, (_, index) => formatDate(new Date(2000, 0, 2 + index), { weekday: 'narrow' })),
      },
      itemStyle: { color: 'transparent', borderWidth: 0.5, borderColor: palette.borderColor, borderRadius: 2 },
    },
    series: [{ type: 'heatmap', coordinateSystem: 'calendar', data: heatmapValues(days.value), emphasis: { disabled: true }, cursor: 'pointer' }],
  }
})

function handleChartClick(params: { value?: unknown }): void {
  const value = params.value
  if (Array.isArray(value) && typeof value[0] === 'string') emit('selectDay', value[0])
}

function handleYearChange(event: Event): void {
  const year = Number((event.target as HTMLSelectElement).value)
  if (Number.isInteger(year) && year !== props.year) emit('changeYear', year)
}

function handleOpenPicked(): void {
  if (pickedDayValid.value) emit('selectDay', pickedDay.value)
}

function handleSelectDay(day: string): void {
  emit('selectDay', day)
}

function handleRetry(): void {
  emit('retry')
}
</script>

<template>
  <ActivityCard
    :title="t(`${A}calendar.title`)"
    :description="t(`${A}calendar.description`, { year })"
    :icon="CalendarDays"
    :status
    :empty="isEmpty"
    :empty-title="t(`${A}calendar.emptyTitle`, { year })"
    :empty-description="t(`${A}calendar.emptyDescription`)"
    @retry="handleRetry"
  >
    <template #controls>
      <label :for="yearSelectId" class="sr-only">{{ t(`${A}year`) }}</label>
      <select :id="yearSelectId" class="select-field h-8 px-2" :value="year" @change="handleYearChange">
        <option v-for="option in years" :key="option" :value="option">{{ option }}</option>
      </select>
    </template>

    <div class="flex flex-col gap-4">
      <dl class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <ActivityStat :label="t(`${A}stats.totalTime`)" :value="formatActivityDuration(summary.totalSeconds, t)" />
        <ActivityStat :label="t(`${A}stats.activeDays`)" :value="formatNumber(summary.activeDays)" />
        <ActivityStat :label="t(`${A}stats.sessions`)" :value="formatNumber(summary.sessions)" />
        <ActivityStat :label="t(`${A}stats.longestStreak`)" :value="t(`${A}units.days`, { count: summary.longestStreak })" />
      </dl>

      <div class="-mx-1 overflow-x-auto px-1">
        <div class="h-[200px] min-w-[760px]">
          <AppChart :option autoresize class="size-full" @click="handleChartClick" />
        </div>
      </div>

      <div class="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div class="min-w-0">
          <h3 class="mb-2 text-xs font-medium text-muted-foreground">{{ t(`${A}calendar.busiestDays`) }}</h3>
          <ul class="flex flex-wrap gap-2">
            <li v-for="day in summary.busiestDays" :key="day.day">
              <button
                type="button"
                class="rounded-md border px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                @click="handleSelectDay(day.day)"
              >
                {{ formatDayLong(day.day) }}
                <span class="ms-1 text-muted-foreground tabular-nums">{{ formatActivityDuration(day.totalSeconds, t) }}</span>
              </button>
            </li>
          </ul>
        </div>
        <div class="flex items-end gap-2">
          <div class="flex flex-col gap-1">
            <label :for="dayInputId" class="text-xs font-medium text-muted-foreground">{{ t(`${A}calendar.openDay`) }}</label>
            <input :id="dayInputId" v-model="pickedDay" type="date" :min="firstDay" :max="lastDay" class="input-field h-8 w-40" />
          </div>
          <Button variant="outline" size="sm" :disabled="!pickedDayValid" @click="handleOpenPicked">{{ t(`${A}calendar.openDayAction`) }}</Button>
        </div>
      </div>
    </div>
  </ActivityCard>
</template>
