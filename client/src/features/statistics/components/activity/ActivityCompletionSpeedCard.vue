<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Rabbit } from '@lucide/vue'
import AppChart from '@/components/charts/AppChart.vue'
import { formatNumber } from '@/i18n/formatters'
import { useActivityCompletionSpeed } from '../../composables/useActivityStatistics'
import { A, completionBucketLabel, windowLabel } from '../../lib/activity-format'
import ActivityCard from './ActivityCard.vue'
import ActivityStat from './ActivityStat.vue'

const { t } = useI18n()
const formatId = useId()
const format = ref<string | null>(null)
const { data, status, reload } = useActivityCompletionSpeed(format)

const isEmpty = computed(() => (data.value?.sampleCount ?? 0) === 0)
const formats = computed(() => {
  const available = data.value?.availableFormats ?? []
  return format.value && !available.includes(format.value) ? [format.value, ...available] : available
})
const description = computed(() =>
  data.value ? `${t(`${A}completionSpeed.description`)} ${windowLabel(data.value.windowDays, t)}.` : t(`${A}completionSpeed.description`),
)

const option = computed(() => {
  const buckets = data.value?.buckets ?? []
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: Array<{ dataIndex: number }>) => {
        const bucket = buckets[params[0]?.dataIndex ?? -1]
        if (!bucket) return ''
        return `${completionBucketLabel(bucket.bucket, t)}<br/><strong>${t(`${A}units.books`, { count: bucket.completionsCount })}</strong>`
      },
    },
    grid: { left: 4, right: 4, top: 12, bottom: 4, containLabel: true },
    xAxis: {
      type: 'category',
      data: buckets.map((bucket) => completionBucketLabel(bucket.bucket, t)),
      axisTick: { show: false },
      axisLabel: { fontSize: 11, interval: 0, hideOverlap: true },
    },
    yAxis: { type: 'value', minInterval: 1, axisLabel: { fontSize: 11 } },
    series: [{ type: 'bar', data: buckets.map((bucket) => bucket.completionsCount), barMaxWidth: 36, itemStyle: { borderRadius: [4, 4, 0, 0] } }],
  }
})

function days(value: number | null): string {
  return value == null ? '-' : t(`${A}units.days`, { count: value })
}

function handleFormatChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  format.value = value || null
}

function handleRetry(): void {
  void reload()
}
</script>

<template>
  <ActivityCard
    :title="t(`${A}tabs.completionSpeed`)"
    :description
    :icon="Rabbit"
    :status
    :empty="isEmpty && !format"
    :empty-title="t(`${A}completionSpeed.empty`)"
    @retry="handleRetry"
  >
    <template #controls>
      <label :for="formatId" class="sr-only">{{ t(`${A}format`) }}</label>
      <select :id="formatId" class="select-field h-8 px-2" :value="format ?? ''" :disabled="status === 'loading'" @change="handleFormatChange">
        <option value="">{{ t(`${A}allFormats`) }}</option>
        <option v-for="option in formats" :key="option" :value="option">{{ option }}</option>
      </select>
    </template>

    <div v-if="data" class="flex flex-col gap-4">
      <dl class="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <ActivityStat :label="t(`${A}completionSpeed.stats.samples`)" :value="formatNumber(data.sampleCount)" />
        <ActivityStat :label="t(`${A}completionSpeed.stats.median`)" :value="days(data.medianDays)" />
        <ActivityStat :label="t(`${A}completionSpeed.stats.p75`)" :value="days(data.percentile75Days)" />
        <ActivityStat :label="t(`${A}completionSpeed.stats.p90`)" :value="days(data.percentile90Days)" />
      </dl>
      <p v-if="isEmpty" class="py-8 text-center text-sm text-muted-foreground">{{ t(`${A}completionSpeed.emptyFormat`) }}</p>
      <div v-else class="h-60"><AppChart :option autoresize class="size-full" /></div>
    </div>
  </ActivityCard>
</template>
