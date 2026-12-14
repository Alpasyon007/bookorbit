<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, NotebookPen, Square } from '@lucide/vue'

import type { ReadingCompanion } from '../composables/useReadingCompanion'
import type { CompanionChapter } from '../lib/text-source'

/** Kept in step with `MAX_NOTES_PER_RUN` in the composable, which is what actually bounds a run. */
const RUN_SIZE = 20

const props = defineProps<{ companion: ReadingCompanion }>()

const { t } = useI18n()

const chapters = computed(() => props.companion.chapters.value ?? [])
const pendingCount = computed(() => props.companion.pendingChapters.value.length)
const running = computed(() => props.companion.summarizing.value)
const busy = computed(() => running.value !== null || Object.values(props.companion.chapterStates.value).some((s) => s.status === 'working'))
const summarizeLabel = computed(() =>
  pendingCount.value > RUN_SIZE
    ? t('bookorbitpp.readingCompanion.recap.summarizeMore', { count: RUN_SIZE })
    : t('bookorbitpp.readingCompanion.recap.summarizeRemaining', { count: pendingCount.value }),
)

function chapterLabel(chapter: CompanionChapter): string {
  return chapter.label ?? t('bookorbitpp.readingCompanion.recap.untitled', { n: chapter.ordinal })
}

function stateOf(chapter: CompanionChapter) {
  return props.companion.chapterStates.value[chapter.key] ?? null
}

function noteOf(chapter: CompanionChapter) {
  return props.companion.notes.value[chapter.key] ?? null
}

function errorOf(chapter: CompanionChapter): string {
  const state = stateOf(chapter)
  return state?.status === 'error' && state.errorCode !== 'READING_HELP_PROVIDER'
    ? t(`bookorbitpp.readingCompanion.errors.${state.errorCode}`)
    : t('bookorbitpp.readingCompanion.recap.failed')
}

function handleSummarize(chapter: CompanionChapter) {
  void props.companion.summarizeChapter(chapter.key)
}

function handleSummarizeRemaining() {
  void props.companion.summarizeRemaining()
}

function handleStop() {
  props.companion.stopSummaries()
}

onMounted(() => {
  void props.companion.loadChapters()
})
</script>

<template>
  <section class="flex flex-col gap-2" :aria-busy="busy">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <h3 class="text-sm font-medium text-foreground">{{ t('bookorbitpp.readingCompanion.recap.chaptersTitle') }}</h3>
        <p class="text-xs leading-relaxed text-muted-foreground">{{ t('bookorbitpp.readingCompanion.recap.chaptersHint') }}</p>
      </div>
    </div>

    <div v-if="companion.chaptersLoading.value && chapters.length === 0" class="flex items-center gap-2 py-3 text-xs text-muted-foreground">
      <Loader2 :size="14" class="animate-spin" />
      {{ t('bookorbitpp.readingCompanion.recap.loadingChapters') }}
    </div>

    <p v-else-if="chapters.length === 0" class="py-2 text-xs text-muted-foreground">{{ t('bookorbitpp.readingCompanion.recap.noChapters') }}</p>

    <template v-else>
      <div v-if="running" class="flex items-center justify-between gap-2 rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
        <span class="flex items-center gap-2">
          <Loader2 :size="13" class="animate-spin" />
          {{ t('bookorbitpp.readingCompanion.recap.progress', { done: running.done + 1, total: running.total }) }}
        </span>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 transition-colors hover:bg-background hover:text-foreground"
          @click="handleStop"
        >
          <Square :size="11" />
          {{ t('bookorbitpp.readingCompanion.recap.stop') }}
        </button>
      </div>
      <button
        v-else-if="pendingCount > 0"
        type="button"
        class="inline-flex items-center justify-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-50"
        :disabled="busy || !companion.ready.value"
        @click="handleSummarizeRemaining"
      >
        <NotebookPen :size="13" />
        {{ summarizeLabel }}
      </button>

      <ol class="flex flex-col divide-y divide-border rounded-lg border border-border">
        <li v-for="chapter in chapters" :key="chapter.key" class="flex flex-col gap-1 px-3 py-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="min-w-0 truncate text-xs font-medium text-foreground">{{ chapterLabel(chapter) }}</span>
            <span v-if="stateOf(chapter)?.status === 'working'" class="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
              <Loader2 :size="12" class="animate-spin" />
              {{ t('bookorbitpp.readingCompanion.recap.working') }}
            </span>
            <button
              v-else-if="!noteOf(chapter) && stateOf(chapter)?.status !== 'short'"
              type="button"
              class="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium text-primary transition-colors hover:bg-primary/10 disabled:pointer-events-none disabled:opacity-50"
              :disabled="busy || !companion.ready.value"
              @click="handleSummarize(chapter)"
            >
              {{ t('bookorbitpp.readingCompanion.recap.summarize') }}
            </button>
          </div>
          <p v-if="noteOf(chapter)" class="text-xs leading-relaxed whitespace-pre-line text-muted-foreground">{{ noteOf(chapter)?.text }}</p>
          <p v-else-if="stateOf(chapter)?.status === 'short'" class="text-[11px] text-muted-foreground">
            {{ t('bookorbitpp.readingCompanion.recap.short') }}
          </p>
          <p v-else-if="stateOf(chapter)?.status === 'error'" class="text-[11px] text-destructive">
            {{ errorOf(chapter) }}
          </p>
        </li>
      </ol>
    </template>
  </section>
</template>
