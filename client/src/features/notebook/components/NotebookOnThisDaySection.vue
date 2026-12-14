<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CalendarHeart, ChevronLeft, ChevronRight } from '@lucide/vue'
import type { NotebookEntry } from '@bookorbit/types'
import { useDisplaySettings } from '@/composables/useDisplaySettings'
import { formatDate } from '@/i18n/formatters'
import { useNotebookOnThisDay } from '../composables/useNotebookOnThisDay'
import { dateFromKey } from '../lib/notebook-dates'
import { notebookEntryKey, notebookReaderLocation } from '../lib/notebook-entry'
import { isNotebookUnavailable } from '../lib/notebook-errors'
import NotebookEntryCard from './NotebookEntryCard.vue'
import NotebookState from './NotebookState.vue'

const props = defineProps<{ today: string; timeZone: string }>()

const { t } = useI18n()
const { openHighlightsInPeek } = useDisplaySettings()
const onThisDay = useNotebookOnThisDay()

const day = ref(props.today)

const dayLabel = computed(() => formatDate(dateFromKey(day.value), { day: 'numeric', month: 'long' }))
const isToday = computed(() => day.value === props.today)
const currentYear = computed(() => Number(day.value.slice(0, 4)))
const unavailable = computed(() => isNotebookUnavailable(onThisDay.error.value))

function shiftDay(delta: number) {
  const date = dateFromKey(day.value)
  date.setDate(date.getDate() + delta)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const dayOfMonth = String(date.getDate()).padStart(2, '0')
  day.value = `${date.getFullYear()}-${month}-${dayOfMonth}`
}

function yearsAgo(year: number): number {
  return currentYear.value - year
}

function readerLocationFor(entry: NotebookEntry) {
  return notebookReaderLocation(entry, onThisDay.books.value[String(entry.bookId)], { peek: openHighlightsInPeek.value })
}

function handlePreviousDay() {
  shiftDay(-1)
}

function handleNextDay() {
  shiftDay(1)
}

function handleToday() {
  day.value = props.today
}

function handleRetry() {
  void onThisDay.load(day.value, props.timeZone)
}

watch(
  () => props.today,
  (today) => {
    day.value = today
  },
)

watch(
  [day, () => props.timeZone],
  () => {
    void onThisDay.load(day.value, props.timeZone)
  },
  { immediate: true },
)
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <button
        type="button"
        class="grid size-9 place-items-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
        :aria-label="t('bookorbitpp.notebook.onThisDay.previousDay')"
        data-testid="on-this-day-previous"
        @click="handlePreviousDay"
      >
        <ChevronLeft :size="15" class="rtl:rotate-180" />
      </button>
      <h2 class="min-w-[9rem] text-center text-sm font-semibold text-foreground" data-testid="on-this-day-label">
        {{ t('bookorbitpp.notebook.onThisDay.heading', { date: dayLabel }) }}
      </h2>
      <button
        type="button"
        class="grid size-9 place-items-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
        :aria-label="t('bookorbitpp.notebook.onThisDay.nextDay')"
        @click="handleNextDay"
      >
        <ChevronRight :size="15" class="rtl:rotate-180" />
      </button>
      <button v-if="!isToday" type="button" class="h-9 rounded-md px-3 text-xs font-semibold text-primary hover:bg-primary/10" @click="handleToday">
        {{ t('bookorbitpp.notebook.onThisDay.today') }}
      </button>
    </div>

    <NotebookState v-if="onThisDay.loading.value" state="loading" />
    <NotebookState v-else-if="unavailable" state="unavailable" />
    <NotebookState v-else-if="onThisDay.error.value" state="error" @retry="handleRetry" />
    <NotebookState
      v-else-if="onThisDay.loaded.value && onThisDay.years.value.length === 0"
      state="empty"
      :icon="CalendarHeart"
      :title="t('bookorbitpp.notebook.empty.onThisDayTitle')"
      :body="t('bookorbitpp.notebook.empty.onThisDayBody', { date: dayLabel })"
    />
    <div v-else class="flex flex-col gap-5">
      <section v-for="group in onThisDay.years.value" :key="group.year" class="rounded-xl border border-border bg-card px-3 sm:px-4">
        <header class="flex items-baseline gap-2 border-b border-border py-2.5">
          <h3 class="text-base font-bold tabular-nums text-foreground">{{ group.year }}</h3>
          <span class="text-xs text-muted-foreground">{{ t('bookorbitpp.notebook.onThisDay.yearsAgo', { count: yearsAgo(group.year) }) }}</span>
        </header>
        <NotebookEntryCard
          v-for="(entry, index) in group.items"
          :key="notebookEntryKey(entry)"
          :entry="entry"
          :first="index === 0"
          :book="onThisDay.books.value[String(entry.bookId)]"
          :reader-location="readerLocationFor(entry)"
        />
      </section>
    </div>
  </section>
</template>
