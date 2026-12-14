<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Gauge } from '@lucide/vue'
import type { ActivityMediaBucket } from '@bookorbit/types'
import AppChart from '@/components/charts/AppChart.vue'
import { formatNumber } from '@/i18n/formatters'
import { useActivityPace } from '../../composables/useActivityStatistics'
import { A, paceBandLabel, windowLabel } from '../../lib/activity-format'
import ActivityCard from './ActivityCard.vue'
import ActivityStat from './ActivityStat.vue'

const MEDIA_OPTIONS: Array<{ value: ActivityMediaBucket | null; key: string }> = [
  { value: null, key: 'all' },
  { value: 'reading', key: 'reading' },
  { value: 'listening', key: 'listening' },
]

const { t } = useI18n()
const formatId = useId()
const format = ref<string | null>(null)
const media = ref<ActivityMediaBucket | null>(null)
const { data, status, reload } = useActivityPace(format, media)

const hasSamples = computed(() => (data.value?.sampleCount ?? 0) > 0)
const filtered = computed(() => format.value !== null || media.value !== null)
const formats = computed(() => {
  const available = data.value?.availableFormats ?? []
  return format.value && !available.includes(format.value) ? [format.value, ...available] : available
})
const description = computed(() =>
  data.value ? `${t(`${A}pace.description`)} ${windowLabel(data.value.windowDays, t)}.` : t(`${A}pace.description`),
)

const option = computed(() => {
  const bands = data.value?.bands ?? []
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params: Array<{ dataIndex: number }>) => {
        const band = bands[params[0]?.dataIndex ?? -1]
        if (!band) return ''
        const progress =
          band.medianProgressDelta == null
            ? '-'
            : t(`${A}pace.percent`, { value: formatNumber(band.medianProgressDelta, { maximumFractionDigits: 1 }) })
        return `${paceBandLabel(band.band, t)}<br/><strong>${progress}</strong> · ${t(`${A}units.sessions`, { count: band.sampleCount })}`
      },
    },
    grid: { left: 4, right: 4, top: 24, bottom: 4, containLabel: true },
    xAxis: {
      type: 'category',
      data: bands.map((band) => paceBandLabel(band.band, t)),
      axisTick: { show: false },
      axisLabel: { fontSize: 11, interval: 0, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      name: t(`${A}pace.axis`),
      nameTextStyle: { fontSize: 11, align: 'left' },
      axisLabel: { fontSize: 11, formatter: '{value}%' },
    },
    series: [{ type: 'bar', data: bands.map((band) => band.medianProgressDelta), barMaxWidth: 36, itemStyle: { borderRadius: [4, 4, 0, 0] } }],
  }
})

function mediaClass(value: ActivityMediaBucket | null): string {
  return media.value === value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
}

function handleMedia(value: ActivityMediaBucket | null): void {
  media.value = value
}

function handleFormatChange(event: Event): void {
  format.value = (event.target as HTMLSelectElement).value || null
}

function handleRetry(): void {
  void reload()
}
</script>

<template>
  <ActivityCard
    :title="t(`${A}tabs.pace`)"
    :description
    :icon="Gauge"
    :status
    :empty="!hasSamples && !filtered"
    :empty-title="t(`${A}pace.empty`)"
    @retry="handleRetry"
  >
    <template #controls>
      <div class="flex items-center gap-1 rounded-md bg-muted p-0.5" role="group" :aria-label="t(`${A}pace.mediaLabel`)">
        <button
          v-for="option in MEDIA_OPTIONS"
          :key="option.key"
          type="button"
          :class="['rounded px-2.5 py-1 text-xs font-medium transition-colors', mediaClass(option.value)]"
          :aria-pressed="media === option.value"
          @click="handleMedia(option.value)"
        >
          {{ t(`${A}pace.media.${option.key}`) }}
        </button>
      </div>
      <label :for="formatId" class="sr-only">{{ t(`${A}format`) }}</label>
      <select :id="formatId" class="select-field h-8 px-2" :value="format ?? ''" :disabled="status === 'loading'" @change="handleFormatChange">
        <option value="">{{ t(`${A}allFormats`) }}</option>
        <option v-for="option in formats" :key="option" :value="option">{{ option }}</option>
      </select>
    </template>

    <div v-if="data" class="flex flex-col gap-4">
      <dl class="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <ActivityStat :label="t(`${A}pace.stats.samples`)" :value="formatNumber(data.sampleCount)" />
      </dl>
      <p v-if="!hasSamples" class="py-8 text-center text-sm text-muted-foreground">{{ t(`${A}pace.emptyFilter`) }}</p>
      <div v-else class="h-64"><AppChart :option autoresize class="size-full" /></div>
    </div>
  </ActivityCard>
</template>
