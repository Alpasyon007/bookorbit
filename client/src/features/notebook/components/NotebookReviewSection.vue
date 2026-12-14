<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { BookOpen, CalendarDays, ChevronLeft, ChevronRight, CircleCheck, RotateCcw, Shuffle, Star } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useDisplaySettings } from '@/composables/useDisplaySettings'
import { formatDate, formatNumber } from '@/i18n/formatters'
import AnnotationBookThumb from '@/features/annotations/components/AnnotationBookThumb.vue'
import { useAnnotationColorNames } from '@/features/annotations/composables/useAnnotationColorNames'
import { useNotebookReview } from '../composables/useNotebookReview'
import { notebookReaderLocation } from '../lib/notebook-entry'
import { isNotebookUnavailable } from '../lib/notebook-errors'
import { notebookBookLocation } from '../lib/notebook-routes'
import NotebookState from './NotebookState.vue'

const props = defineProps<{ today: string }>()

const { t } = useI18n()
const { openHighlightsInPeek } = useDisplaySettings()
const colorNames = useAnnotationColorNames()
const review = useNotebookReview()

const current = review.current
const book = review.currentBook
const total = computed(() => review.items.value.length)
const position = computed(() => Math.min(review.index.value + 1, total.value))
const unavailable = computed(() => isNotebookUnavailable(review.error.value))
const readerLocation = computed(() =>
  current.value ? notebookReaderLocation(current.value, book.value, { peek: openHighlightsInPeek.value }) : null,
)
const bookLink = computed(() => (current.value ? notebookBookLocation(current.value.bookId) : null))
const written = computed(() =>
  current.value ? formatDate(new Date(current.value.createdAt), { day: 'numeric', month: 'long', year: 'numeric' }) : '',
)
const colorLabel = computed(() => (current.value ? colorNames.displayName(current.value.color, t) : ''))
const modeHint = computed(() =>
  review.mode.value === 'daily' ? t('bookorbitpp.notebook.review.dailyHint') : t('bookorbitpp.notebook.review.shuffleHint'),
)
const progress = computed(() => (total.value === 0 ? 0 : (Math.min(review.index.value, total.value) / total.value) * 100))

function handleDaily() {
  void review.loadDaily(props.today)
}

function handleShuffle() {
  void review.shuffle()
}

function handleNext() {
  review.next()
}

function handlePrevious() {
  review.previous()
}

function handleRestart() {
  review.restart()
}

function handleRetry() {
  if (review.mode.value === 'shuffle') void review.shuffle({}, review.seed.value ?? undefined)
  else handleDaily()
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowRight') handleNext()
  else if (event.key === 'ArrowLeft') handlePrevious()
}

onMounted(handleDaily)
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <div class="inline-flex rounded-md border border-border p-0.5" role="group" :aria-label="t('bookorbitpp.notebook.review.modeLabel')">
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-[5px] px-3 text-xs font-semibold transition-colors"
          :class="review.mode.value === 'daily' ? 'bg-primary/15 text-foreground' : 'text-muted-foreground hover:text-foreground'"
          :aria-pressed="review.mode.value === 'daily'"
          data-testid="review-daily"
          @click="handleDaily"
        >
          <CalendarDays :size="13" />
          {{ t('bookorbitpp.notebook.review.daily') }}
        </button>
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-[5px] px-3 text-xs font-semibold transition-colors"
          :class="review.mode.value === 'shuffle' ? 'bg-primary/15 text-foreground' : 'text-muted-foreground hover:text-foreground'"
          :aria-pressed="review.mode.value === 'shuffle'"
          data-testid="review-shuffle"
          @click="handleShuffle"
        >
          <Shuffle :size="13" />
          {{ t('bookorbitpp.notebook.review.shuffle') }}
        </button>
      </div>
      <p class="text-xs text-muted-foreground">{{ modeHint }}</p>
    </div>

    <NotebookState v-if="review.loading.value" state="loading" />
    <NotebookState v-else-if="unavailable" state="unavailable" />
    <NotebookState v-else-if="review.error.value" state="error" @retry="handleRetry" />
    <NotebookState
      v-else-if="review.loaded.value && total === 0"
      state="empty"
      :title="t('bookorbitpp.notebook.empty.reviewTitle')"
      :body="t('bookorbitpp.notebook.empty.reviewBody')"
    />
    <NotebookState v-else-if="review.finished.value" state="empty" :icon="CircleCheck" :title="t('bookorbitpp.notebook.review.done')">
      <div class="flex flex-wrap justify-center gap-2">
        <Button variant="outline" size="sm" class="gap-1.5" @click="handleRestart">
          <RotateCcw :size="13" />
          {{ t('bookorbitpp.notebook.review.again') }}
        </Button>
        <Button size="sm" class="gap-1.5" @click="handleShuffle">
          <Shuffle :size="13" />
          {{ t('bookorbitpp.notebook.review.shuffle') }}
        </Button>
      </div>
    </NotebookState>
    <div v-else-if="current" class="mx-auto flex w-full max-w-2xl flex-col gap-3" tabindex="0" data-testid="review-card" @keydown="handleKeydown">
      <div class="flex items-center gap-3">
        <div class="h-1 flex-1 overflow-hidden rounded-full bg-muted">
          <span class="block h-full bg-primary transition-[width]" :style="{ width: `${progress}%` }" />
        </div>
        <span class="text-xs tabular-nums text-muted-foreground">
          {{ t('bookorbitpp.notebook.review.progress', { current: formatNumber(position), total: formatNumber(total) }) }}
        </span>
      </div>

      <article class="rounded-xl border border-border bg-card p-5 sm:p-7">
        <div class="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span class="size-2.5 rounded-full" :style="{ backgroundColor: current.color }" aria-hidden="true" />
          <span>{{ colorLabel }}</span>
          <span aria-hidden="true">&middot;</span>
          <time :datetime="current.createdAt">{{ written }}</time>
          <Star
            v-if="current.starredAt"
            :size="12"
            class="fill-current text-[var(--pill-warning)]"
            :aria-label="t('bookorbitpp.notebook.entry.starred')"
          />
        </div>
        <blockquote class="mt-4 border-l-[3px] pl-4" :style="{ borderColor: current.color }">
          <p class="whitespace-pre-line font-serif text-lg leading-relaxed text-foreground sm:text-xl">{{ current.text }}</p>
        </blockquote>
        <div v-if="current.note" class="mt-4 rounded-md bg-muted/50 px-3 py-2">
          <span class="block text-[10px] font-bold uppercase tracking-[0.12em] text-primary">{{ t('bookorbitpp.notebook.entry.note') }}</span>
          <p class="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-foreground">{{ current.note }}</p>
        </div>
        <div class="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <RouterLink v-if="bookLink" :to="bookLink" class="flex min-w-0 flex-1 items-center gap-2.5 hover:text-primary">
            <AnnotationBookThumb :book-id="current.bookId" :title="book?.title" class="h-[45px] w-[30px]" />
            <span class="flex min-w-0 flex-col">
              <span class="truncate text-sm font-semibold text-foreground">{{ book?.title ?? t('bookorbitpp.notebook.entry.unknownBook') }}</span>
              <span v-if="book?.author" class="truncate text-xs text-muted-foreground">{{ book.author }}</span>
              <span v-if="current.chapterTitle" class="truncate text-[11px] text-muted-foreground">{{ current.chapterTitle }}</span>
            </span>
          </RouterLink>
          <Button v-if="readerLocation" as-child variant="outline" size="sm" class="gap-1.5">
            <RouterLink :to="readerLocation">
              <BookOpen :size="13" />
              {{ t('bookorbitpp.notebook.entry.openInReader') }}
            </RouterLink>
          </Button>
        </div>
      </article>

      <div class="flex items-center justify-between gap-2">
        <Button variant="outline" class="gap-1.5" :disabled="review.index.value === 0" data-testid="review-previous" @click="handlePrevious">
          <ChevronLeft :size="15" class="rtl:rotate-180" />
          {{ t('bookorbitpp.notebook.review.previous') }}
        </Button>
        <Button class="gap-1.5" data-testid="review-next" @click="handleNext">
          {{ t('bookorbitpp.notebook.review.next') }}
          <ChevronRight :size="15" class="rtl:rotate-180" />
        </Button>
      </div>
    </div>
  </section>
</template>
