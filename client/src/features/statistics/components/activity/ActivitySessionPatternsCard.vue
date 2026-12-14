<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Timer } from '@lucide/vue'
import AppChart from '@/components/charts/AppChart.vue'
import { formatNumber } from '@/i18n/formatters'
import { formatDay } from '@/features/reading-history/lib/history-format'
import { useActivitySessionPatterns } from '../../composables/useActivityStatistics'
import { A, formatActivityDuration, sessionBucketLabel, windowLabel } from '../../lib/activity-format'
import ActivityCard from './ActivityCard.vue'
import ActivityStat from './ActivityStat.vue'

const { t } = useI18n()
const { data, status, reload } = useActivitySessionPatterns()

const isEmpty = computed(() => (data.value?.sampleCount ?? 0) === 0)
const description = computed(() =>
  data.value ? `${t(`${A}sessionPatterns.description`)} ${windowLabel(data.value.windowDays, t)}.` : t(`${A}sessionPatterns.description`),
)

const bucketOption = computed(() => {
  const buckets = data.value?.durationBuckets ?? []
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: Array<{ dataIndex: number }>) => {
        const bucket = buckets[params[0]?.dataIndex ?? -1]
        if (!bucket) return ''
        return `${sessionBucketLabel(bucket.bucket, t)}<br/><strong>${t(`${A}units.sessions`, { count: bucket.sessionsCount })}</strong> · ${formatActivityDuration(bucket.totalSeconds, t)}`
      },
    },
    grid: { left: 4, right: 4, top: 12, bottom: 4, containLabel: true },
    xAxis: {
      type: 'category',
      data: buckets.map((bucket) => sessionBucketLabel(bucket.bucket, t)),
      axisTick: { show: false },
      axisLabel: { fontSize: 11 },
    },
    yAxis: { type: 'value', minInterval: 1, axisLabel: { fontSize: 11 } },
    series: [{ type: 'bar', data: buckets.map((bucket) => bucket.sessionsCount), barMaxWidth: 36, itemStyle: { borderRadius: [4, 4, 0, 0] } }],
  }
})

const weekOption = computed(() => {
  const weeks = data.value?.weeks ?? []
  return {
    tooltip: {
      trigger: 'axis',
      formatter: (params: Array<{ dataIndex: number }>) => {
        const week = weeks[params[0]?.dataIndex ?? -1]
        if (!week) return ''
        return `${t(`${A}sessionPatterns.weekOf`, { date: formatDay(week.weekStart) })}<br/><strong>${t(`${A}units.sessions`, { count: week.sessionsCount })}</strong> · ${formatActivityDuration(week.totalSeconds, t)}`
      },
    },
    grid: { left: 4, right: 4, top: 12, bottom: 4, containLabel: true },
    xAxis: { type: 'category', data: weeks.map((week) => formatDay(week.weekStart)), axisTick: { show: false }, axisLabel: { fontSize: 11 } },
    yAxis: { type: 'value', minInterval: 1, axisLabel: { fontSize: 11 } },
    series: [{ type: 'bar', data: weeks.map((week) => week.sessionsCount), barMaxWidth: 10, itemStyle: { borderRadius: [2, 2, 0, 0] } }],
  }
})

function handleRetry(): void {
  void reload()
}
</script>

<template>
  <ActivityCard
    :title="t(`${A}tabs.sessionPatterns`)"
    :description
    :icon="Timer"
    :status
    :empty="isEmpty"
    :empty-title="t(`${A}sessionPatterns.empty`)"
    @retry="handleRetry"
  >
    <div v-if="data" class="flex flex-col gap-4">
      <dl class="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <ActivityStat :label="t(`${A}sessionPatterns.stats.samples`)" :value="formatNumber(data.sampleCount)" />
        <ActivityStat :label="t(`${A}sessionPatterns.stats.typical`)" :value="formatActivityDuration(data.typicalDurationSeconds, t)" />
        <ActivityStat :label="t(`${A}sessionPatterns.stats.median`)" :value="formatActivityDuration(data.medianDurationSeconds, t)" />
        <ActivityStat
          :label="t(`${A}sessionPatterns.stats.perWeek`)"
          :value="data.sessionsPerActiveWeek == null ? '-' : formatNumber(data.sessionsPerActiveWeek, { maximumFractionDigits: 1 })"
        />
      </dl>
      <div class="grid gap-4 lg:grid-cols-2">
        <figure class="flex flex-col gap-1">
          <figcaption class="text-xs font-medium text-muted-foreground">{{ t(`${A}sessionPatterns.chartDurations`) }}</figcaption>
          <div class="h-56"><AppChart :option="bucketOption" autoresize class="size-full" /></div>
        </figure>
        <figure class="flex flex-col gap-1">
          <figcaption class="text-xs font-medium text-muted-foreground">{{ t(`${A}sessionPatterns.chartWeeks`) }}</figcaption>
          <div class="h-56"><AppChart :option="weekOption" autoresize class="size-full" /></div>
        </figure>
      </div>
    </div>
  </ActivityCard>
</template>
