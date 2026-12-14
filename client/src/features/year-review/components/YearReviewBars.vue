<script setup lang="ts">
import { computed } from 'vue'
import AppChart from '@/components/charts/AppChart.vue'
import { useChartTokens } from '@/composables/useChartTokens'
import { accentColor } from '../lib/accent-color'

const props = defineProps<{
  values: number[]
  labels: string[]
  highlight: number | null
  unit: 'month' | 'hour'
  hue: number
}>()

const tokens = useChartTokens()

const option = computed(() => {
  const color = accentColor(props.hue, tokens.value.color('--primary'))
  const muted = tokens.value.color('--muted-foreground')
  return {
    animation: false,
    grid: { left: 0, right: 0, top: 8, bottom: 0, containLabel: true },
    xAxis: {
      type: 'category',
      data: props.labels,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: muted, fontSize: 11, interval: props.unit === 'hour' ? 5 : 0 },
    },
    yAxis: { type: 'value', show: false, min: 0 },
    series: [
      {
        type: 'bar',
        silent: true,
        barCategoryGap: props.unit === 'hour' ? '20%' : '30%',
        data: props.values.map((value, index) => ({
          value,
          itemStyle: {
            color,
            opacity: props.highlight === null || props.highlight === index ? 1 : 0.35,
            borderRadius: [4, 4, 0, 0],
          },
        })),
      },
    ],
  }
})
</script>

<template>
  <div class="h-32 w-full sm:h-36" aria-hidden="true">
    <AppChart :option autoresize class="size-full" />
  </div>
</template>
