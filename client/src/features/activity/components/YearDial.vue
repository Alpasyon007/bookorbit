<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check } from '@lucide/vue'
import type { FinishedBook, ReadingCalendarDay } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'
import { formatLongDay, monthName } from '@/features/statistics/shared/lib/format'
import { buildYearDial, DIAL_SIZE, dialDayAt } from '../lib/year-dial'

const props = defineProps<{
  year: number
  today: string
  days: readonly ReadingCalendarDay[]
  finished: readonly FinishedBook[]
  finishedCount: number
  goalBooks: number | null
  goalReached: boolean
}>()
const emit = defineEmits<{ day: [day: string] }>()

const { t } = useI18n()
const dial = computed(() => buildYearDial(props.year, props.today, props.days, props.finished))
const isCurrent = computed(() => dial.value.today !== null)
const month = computed(() => Number(props.today.slice(5, 7)) - 1)
const label = computed(() =>
  t('bookorbitpp.activity.dial.label', { year: String(props.year), books: props.finishedCount, days: dial.value.bars.length }),
)

function letterOf(index: number): string {
  return [...monthName(index)][0]?.toLocaleUpperCase() ?? ''
}

function handleClick(event: MouseEvent) {
  const box = (event.currentTarget as SVGElement).getBoundingClientRect()
  const day = dialDayAt(props.year, props.today, {
    x: ((event.clientX - box.left) / box.width) * DIAL_SIZE,
    y: ((event.clientY - box.top) / box.height) * DIAL_SIZE,
  })
  if (day) emit('day', day)
}
</script>

<template>
  <div class="relative mx-auto aspect-square w-full max-w-[26rem]">
    <svg :viewBox="`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`" class="size-full cursor-pointer" role="img" :aria-label="label" @click="handleClick">
      <circle :cx="DIAL_SIZE / 2" :cy="DIAL_SIZE / 2" r="120" fill="none" class="stroke-border" stroke-width="1" />
      <line
        v-for="bar in dial.bars"
        :key="bar.day"
        :x1="bar.from.x"
        :y1="bar.from.y"
        :x2="bar.to.x"
        :y2="bar.to.y"
        class="stroke-primary"
        stroke-width="2"
        stroke-linecap="round"
      >
        <title>{{ formatLongDay(bar.day) }}</title>
      </line>
      <circle v-for="dot in dial.dots" :key="dot.key" :cx="dot.x" :cy="dot.y" r="2.4" class="fill-success" />
      <line
        v-if="dial.today"
        :x1="dial.today.from.x"
        :y1="dial.today.from.y"
        :x2="dial.today.to.x"
        :y2="dial.today.to.y"
        class="stroke-foreground"
        stroke-width="1.5"
      />
      <text
        v-for="letter in dial.letters"
        :key="letter.month"
        :x="letter.x"
        :y="letter.y"
        text-anchor="middle"
        dominant-baseline="central"
        font-size="11"
        :class="isCurrent && letter.month === month ? 'fill-foreground font-bold' : 'fill-muted-foreground font-medium'"
      >
        {{ letterOf(letter.month) }}
      </text>
    </svg>

    <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center" aria-hidden="true">
      <p class="text-[10.5px] font-semibold tracking-[0.12em] text-muted-foreground uppercase tabular-nums">
        {{ isCurrent ? t('bookorbitpp.activity.dial.yearDay', { year: String(year), day: dial.dayNumber }) : year }}
      </p>
      <p class="text-6xl leading-none font-bold tracking-tight text-foreground tabular-nums">{{ formatNumber(finishedCount) }}</p>
      <p class="mt-1.5 text-sm text-muted-foreground">
        {{
          goalBooks ? t('bookorbitpp.activity.dial.ofGoal', { count: goalBooks }) : t('bookorbitpp.activity.dial.finished', { count: finishedCount })
        }}
      </p>
      <p v-if="goalReached" class="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-success">
        <Check :size="13" aria-hidden="true" />{{ t('bookorbitpp.activity.dial.goalReached') }}
      </p>
    </div>
  </div>
</template>
