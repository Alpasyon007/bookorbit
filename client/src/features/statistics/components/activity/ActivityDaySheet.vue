<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { AlertCircle, BookOpen, Headphones, Loader2 } from '@lucide/vue'
import { READING_SESSION_SOURCE_BUCKET_LABELS, READING_SESSION_SOURCE_BUCKETS, type ActivityDayDetailResponse } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { formatDate, formatNumber } from '@/i18n/formatters'
import { useCoverVersions } from '@/features/book/composables/useCoverVersions'
import { formatDayWithWeekday } from '@/features/reading-history/lib/history-format'
import { useActivityDay } from '../../composables/useActivityStatistics'
import { A, formatActivityDuration } from '../../lib/activity-format'
import { SOURCE_BUCKET_COLOR_TOKENS } from '../../lib/source-bucket-colors'
import ActivityStat from './ActivityStat.vue'

type Session = ActivityDayDetailResponse['sessions'][number]

const props = defineProps<{
  day: string | null
}>()

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const { coverUrl } = useCoverVersions()
const { data, status, reload } = useActivityDay(() => props.day)

const open = computed(() => props.day !== null)
const detail = computed(() => (data.value && data.value.day === props.day ? data.value : null))
const sources = computed(() => {
  const bySource = detail.value?.totals.bySource
  if (!bySource) return []
  return READING_SESSION_SOURCE_BUCKETS.filter((bucket) => (bySource[bucket] ?? 0) > 0).map((bucket) => ({
    bucket,
    label: READING_SESSION_SOURCE_BUCKET_LABELS[bucket],
    seconds: bySource[bucket],
  }))
})

function handleOpenChange(value: boolean): void {
  if (!value) emit('close')
}

function handleRetry(): void {
  void reload()
}

function timeOf(iso: string): string {
  return formatDate(new Date(iso), { hour: 'numeric', minute: '2-digit' })
}

function sessionCover(session: Session): string | null {
  return session.hasCover ? coverUrl(session.bookId, 'thumbnail', session.coverVersion) : null
}

function sourceStyle(bucket: Session['sourceBucket']): Record<string, string> {
  const token = `var(${SOURCE_BUCKET_COLOR_TOKENS[bucket]})`
  return { color: token, backgroundColor: `color-mix(in oklch, ${token} 15%, transparent)` }
}

function progressLabel(delta: number | null): string | null {
  if (delta == null || delta <= 0) return null
  return t(`${A}day.progress`, { value: formatNumber(delta, { maximumFractionDigits: 1 }) })
}
</script>

<template>
  <Sheet :open @update:open="handleOpenChange">
    <SheetContent side="right" class="w-[92dvw] max-w-[92dvw] sm:w-[440px] sm:max-w-[440px]">
      <SheetHeader>
        <SheetTitle>{{ day ? formatDayWithWeekday(day) : '' }}</SheetTitle>
        <SheetDescription>{{ t(`${A}day.description`) }}</SheetDescription>
      </SheetHeader>

      <div class="flex-1 overflow-y-auto px-4 pb-6">
        <div v-if="status === 'loading' || status === 'idle'" class="flex justify-center py-12" role="status" :aria-label="t(`${A}loading`)">
          <Loader2 class="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
        </div>

        <div v-else-if="status !== 'ready' || !detail" class="flex flex-col items-center gap-3 py-12 text-center text-muted-foreground" role="alert">
          <AlertCircle class="size-6" aria-hidden="true" />
          <p class="text-sm">{{ status === 'unavailable' ? t(`${A}unavailable`) : t(`${A}day.error`) }}</p>
          <Button v-if="status === 'error'" variant="outline" size="sm" @click="handleRetry">{{ t(`${A}retry`) }}</Button>
        </div>

        <p v-else-if="detail.sessions.length === 0" class="py-12 text-center text-sm text-muted-foreground">{{ t(`${A}day.empty`) }}</p>

        <div v-else class="flex flex-col gap-5">
          <dl class="grid grid-cols-2 gap-2">
            <ActivityStat :label="t(`${A}stats.totalTime`)" :value="formatActivityDuration(detail.totals.totalSeconds, t)" />
            <ActivityStat :label="t(`${A}stats.sessions`)" :value="formatNumber(detail.totals.sessionsCount)" />
            <ActivityStat
              v-if="detail.totals.readingSeconds > 0 && detail.totals.listeningSeconds > 0"
              :label="t(`${A}stats.reading`)"
              :value="formatActivityDuration(detail.totals.readingSeconds, t)"
            />
            <ActivityStat
              v-if="detail.totals.readingSeconds > 0 && detail.totals.listeningSeconds > 0"
              :label="t(`${A}stats.listening`)"
              :value="formatActivityDuration(detail.totals.listeningSeconds, t)"
            />
          </dl>

          <div v-if="sources.length > 1">
            <h3 class="mb-2 text-xs font-medium text-muted-foreground">{{ t(`${A}day.sources`) }}</h3>
            <ul class="flex flex-wrap gap-1.5">
              <li
                v-for="source in sources"
                :key="source.bucket"
                class="rounded-full px-2 py-0.5 text-xs font-medium"
                :style="sourceStyle(source.bucket)"
              >
                {{ source.label }} · {{ formatActivityDuration(source.seconds, t) }}
              </li>
            </ul>
          </div>

          <ol class="flex flex-col gap-2">
            <li v-for="session in detail.sessions" :key="session.id" class="flex items-start gap-3 rounded-lg border p-2.5">
              <span
                class="flex aspect-[2/3] w-10 shrink-0 items-center justify-center overflow-hidden rounded-[3px] border bg-muted"
                aria-hidden="true"
              >
                <img v-if="sessionCover(session)" :src="sessionCover(session)!" alt="" loading="lazy" class="size-full object-cover" />
                <BookOpen v-else class="size-4 text-muted-foreground" />
              </span>
              <div class="flex min-w-0 flex-1 flex-col gap-1">
                <RouterLink
                  :to="{ name: 'book-detail', params: { bookId: session.bookId } }"
                  class="truncate text-sm font-medium text-foreground hover:underline focus-visible:underline focus-visible:outline-none"
                >
                  {{ session.bookTitle || t(`${A}day.untitled`) }}
                </RouterLink>
                <p class="text-xs text-muted-foreground tabular-nums">
                  {{ t(`${A}day.timeRange`, { start: timeOf(session.startedAt), end: timeOf(session.endedAt) }) }}
                </p>
                <div class="flex flex-wrap items-center gap-1.5 text-xs">
                  <span class="inline-flex items-center gap-1 font-semibold text-foreground tabular-nums">
                    <Headphones v-if="session.mediaBucket === 'listening'" class="size-3.5" aria-hidden="true" />
                    <BookOpen v-else class="size-3.5" aria-hidden="true" />
                    <span class="sr-only">{{ session.mediaBucket === 'listening' ? t(`${A}stats.listening`) : t(`${A}stats.reading`) }}</span>
                    {{ formatActivityDuration(session.durationOnDaySeconds, t) }}
                  </span>
                  <span class="rounded-full px-1.5 py-0.5 font-medium" :style="sourceStyle(session.sourceBucket)">
                    {{ READING_SESSION_SOURCE_BUCKET_LABELS[session.sourceBucket] }}
                  </span>
                  <span v-if="session.format" class="rounded-full bg-muted px-1.5 py-0.5 text-muted-foreground uppercase">{{ session.format }}</span>
                  <span v-if="progressLabel(session.progressDelta)" class="text-muted-foreground">{{ progressLabel(session.progressDelta) }}</span>
                </div>
              </div>
            </li>
          </ol>
        </div>
      </div>
    </SheetContent>
  </Sheet>
</template>
