<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, RefreshCw, Sparkles, Square } from '@lucide/vue'

import type { CompanionEntry } from '../lib/history-store'

const props = defineProps<{
  entry: CompanionEntry
  canAskCarefully: boolean
  /** Another answer is being written, so actions that start one wait. */
  busy: boolean
}>()

const emit = defineEmits<{
  cancel: []
  careful: [id: string]
  retry: [entry: CompanionEntry]
}>()

const { t } = useI18n()

const question = computed(() => {
  const { mode, term } = props.entry
  if (mode === 'recap') return t('bookorbitpp.readingCompanion.entry.recapQuestion')
  return t(mode === 'who' ? 'bookorbitpp.readingCompanion.who.question' : 'bookorbitpp.readingCompanion.ask.question', { term: term ?? '' })
})

const askedAt = computed(() => {
  const { chapterLabel, fraction } = props.entry
  if (chapterLabel) return t('bookorbitpp.readingCompanion.entry.atChapter', { chapter: chapterLabel })
  if (fraction === null) return null
  const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 0 }).format(fraction)
  return t('bookorbitpp.readingCompanion.entry.atPercent', { percent })
})

const notFoundText = computed(() =>
  t(props.entry.mode === 'ask' ? 'bookorbitpp.readingCompanion.entry.notFoundAsk' : 'bookorbitpp.readingCompanion.entry.notFoundWho', {
    term: props.entry.term ?? '',
  }),
)

const errorText = computed(() => t(`bookorbitpp.readingCompanion.errors.${props.entry.errorCode ?? 'READING_HELP_PROVIDER'}`))
const showCareful = computed(() => props.entry.status === 'done' && props.canAskCarefully && !props.entry.careful && !props.busy)
const canRetry = computed(() => props.entry.status === 'error' && !props.busy && props.entry.errorCode !== 'READING_HELP_OFF')

function handleCancel() {
  emit('cancel')
}

function handleCareful() {
  emit('careful', props.entry.id)
}

function handleRetry() {
  emit('retry', props.entry)
}
</script>

<template>
  <article class="rounded-lg border border-border bg-background/60 p-3" :aria-busy="entry.status === 'streaming'">
    <header class="mb-1.5 flex items-start justify-between gap-2">
      <h3 class="min-w-0 text-sm font-medium leading-snug text-foreground break-words">{{ question }}</h3>
      <div class="flex shrink-0 flex-wrap justify-end gap-1">
        <span v-if="entry.careful && entry.status === 'done'" class="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
          {{ t('bookorbitpp.readingCompanion.entry.carefulBadge') }}
        </span>
        <span v-if="entry.cached" class="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          {{ t('bookorbitpp.readingCompanion.entry.cachedBadge') }}
        </span>
      </div>
    </header>

    <p v-if="entry.status === 'not-found'" class="text-sm leading-relaxed text-muted-foreground">{{ notFoundText }}</p>

    <template v-else-if="entry.status === 'error'">
      <p class="text-sm leading-relaxed text-destructive" role="alert">{{ errorText }}</p>
      <button
        v-if="canRetry"
        type="button"
        class="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
        @click="handleRetry"
      >
        <RefreshCw :size="12" />
        {{ t('bookorbitpp.readingCompanion.status.retry') }}
      </button>
    </template>

    <template v-else>
      <p v-if="entry.answer" class="text-sm leading-relaxed whitespace-pre-line text-foreground" aria-live="polite">{{ entry.answer }}</p>
      <div v-if="entry.status === 'streaming'" class="mt-1 flex items-center justify-between gap-2">
        <span class="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 :size="14" class="animate-spin" />
          {{ t('bookorbitpp.readingCompanion.entry.reading') }}
        </span>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          @click="handleCancel"
        >
          <Square :size="11" />
          {{ t('bookorbitpp.readingCompanion.entry.cancel') }}
        </button>
      </div>
    </template>

    <footer v-if="askedAt || showCareful" class="mt-2 flex flex-wrap items-center justify-between gap-2">
      <span v-if="askedAt" class="min-w-0 truncate text-[11px] text-muted-foreground">{{ askedAt }}</span>
      <button
        v-if="showCareful"
        type="button"
        class="ms-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
        @click="handleCareful"
      >
        <Sparkles :size="12" />
        {{ t('bookorbitpp.readingCompanion.entry.careful') }}
      </button>
    </footer>
  </article>
</template>
