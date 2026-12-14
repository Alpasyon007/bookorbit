<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { ArchiveRestore, BookOpen, CloudOff, LoaderCircle, Pencil, RotateCcw, Trash2, X } from '@lucide/vue'
import type { BookJournalEntry } from '@bookorbit/types'
import { formatDateTime, formatNumber } from '@/i18n/formatters'
import { relativeTimestamp } from '@/lib/relative-time'
import type { JournalDraft, JournalEntryView } from '../composables/useBookJournal'
import { formatAudioPosition } from '../lib/notebook-dates'
import JournalComposer from './JournalComposer.vue'

const props = withDefaults(
  defineProps<{
    entry: JournalEntryView | BookJournalEntry
    /** The trash list shows restore and delete-forever instead of edit and trash. */
    trashed?: boolean
    busy?: boolean
    readerLocation?: RouteLocationRaw | null
    first?: boolean
  }>(),
  { trashed: false, busy: false, readerLocation: null, first: false },
)

const emit = defineEmits<{
  update: [clientId: string, draft: JournalDraft]
  trash: [clientId: string]
  retry: [clientId: string]
  discard: [clientId: string]
  restore: [clientId: string]
  purge: [clientId: string]
}>()

const { t } = useI18n()
const editing = ref(false)

const syncState = computed(() => ('syncState' in props.entry ? props.entry.syncState : null))
const unsent = computed(() => 'pendingCreate' in props.entry && props.entry.pendingCreate !== null)
const written = computed(() => formatDateTime(new Date(props.entry.createdAt)))
const edited = computed(() => !unsent.value && props.entry.updatedAt.slice(0, 16) !== props.entry.createdAt.slice(0, 16))
const draft = computed<JournalDraft>(() => ({
  body: props.entry.body,
  quote: props.entry.quote,
  chapterTitle: props.entry.chapterTitle,
  positionPercent: props.entry.positionPercent,
}))
const position = computed(() => {
  if (props.entry.positionPercent != null) {
    return t('bookorbitpp.notebook.entry.percent', { percent: formatNumber(Math.round(props.entry.positionPercent)) })
  }
  if (props.entry.positionSeconds != null)
    return t('bookorbitpp.notebook.entry.audioPosition', { time: formatAudioPosition(props.entry.positionSeconds) })
  return null
})
const deleted = computed(() =>
  props.entry.deletedAt ? t('bookorbitpp.notebook.trash.deletedAt', { when: relativeTimestamp(props.entry.deletedAt) }) : null,
)

function handleEdit() {
  editing.value = true
}

function handleCancelEdit() {
  editing.value = false
}

function handleSubmitEdit(next: JournalDraft) {
  editing.value = false
  emit('update', props.entry.clientId, next)
}

function handleTrash() {
  emit('trash', props.entry.clientId)
}

function handleRetry() {
  emit('retry', props.entry.clientId)
}

function handleDiscard() {
  emit('discard', props.entry.clientId)
}

function handleRestore() {
  emit('restore', props.entry.clientId)
}

function handlePurge() {
  emit('purge', props.entry.clientId)
}
</script>

<template>
  <article class="py-3.5" :class="first ? '' : 'border-t border-border/50'" data-testid="journal-entry" :data-client-id="entry.clientId">
    <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
      <time :datetime="entry.createdAt" class="font-semibold text-foreground">{{ written }}</time>
      <span v-if="edited" class="italic">{{ t('bookorbitpp.notebook.entry.edited') }}</span>
      <span v-if="entry.chapterTitle" class="max-w-full truncate">&middot; {{ entry.chapterTitle }}</span>
      <span v-if="position">&middot; {{ position }}</span>
      <span v-if="syncState === 'saving'" class="inline-flex items-center gap-1" role="status">
        <LoaderCircle :size="11" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
        {{ t('bookorbitpp.notebook.journal.saving') }}
      </span>
      <span v-else-if="syncState === 'failed'" class="inline-flex items-center gap-1 text-destructive" data-testid="journal-failed">
        <CloudOff :size="11" aria-hidden="true" />
        {{ t('bookorbitpp.notebook.journal.failed') }}
      </span>
    </div>

    <JournalComposer
      v-if="editing"
      class="mt-2"
      :initial="draft"
      :submit-label="t('common.save')"
      :busy="busy"
      cancellable
      :id-prefix="`journal-edit-${entry.clientId}`"
      @submit="handleSubmitEdit"
      @cancel="handleCancelEdit"
    />
    <template v-else>
      <blockquote v-if="entry.quote" class="mt-2 border-l-[3px] border-border pl-3 text-sm italic leading-relaxed text-muted-foreground">
        {{ entry.quote }}
      </blockquote>
      <p class="mt-1.5 whitespace-pre-line text-[15px] leading-relaxed text-foreground">{{ entry.body }}</p>
    </template>

    <div v-if="!editing" class="mt-2 flex flex-wrap items-center gap-1">
      <span v-if="deleted" class="me-auto text-[11px] text-muted-foreground">{{ deleted }}</span>
      <template v-if="trashed">
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-foreground hover:bg-muted hover:text-primary disabled:opacity-50"
          :disabled="busy"
          data-testid="journal-restore"
          @click="handleRestore"
        >
          <ArchiveRestore :size="13" />
          {{ t('bookorbitpp.notebook.trash.restore') }}
        </button>
        <button
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-50"
          :disabled="busy"
          data-testid="journal-purge"
          @click="handlePurge"
        >
          <Trash2 :size="13" />
          {{ t('bookorbitpp.notebook.trash.deleteForever') }}
        </button>
      </template>
      <template v-else-if="unsent">
        <button
          v-if="syncState === 'failed'"
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-foreground hover:bg-muted hover:text-primary"
          data-testid="journal-retry"
          @click="handleRetry"
        >
          <RotateCcw :size="13" />
          {{ t('bookorbitpp.notebook.journal.retry') }}
        </button>
        <button
          v-if="syncState === 'failed'"
          type="button"
          class="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
          data-testid="journal-discard"
          @click="handleDiscard"
        >
          <X :size="13" />
          {{ t('bookorbitpp.notebook.journal.discard') }}
        </button>
      </template>
      <template v-else>
        <RouterLink
          v-if="readerLocation && entry.cfi"
          :to="readerLocation"
          class="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-primary"
          :aria-label="t('bookorbitpp.notebook.entry.openInReader')"
          :title="t('bookorbitpp.notebook.entry.openInReader')"
        >
          <BookOpen :size="14" />
        </RouterLink>
        <button
          type="button"
          class="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-primary disabled:opacity-50"
          :disabled="busy"
          :aria-label="t('bookorbitpp.notebook.entry.edit')"
          :title="t('bookorbitpp.notebook.entry.edit')"
          data-testid="journal-edit"
          @click="handleEdit"
        >
          <Pencil :size="14" />
        </button>
        <button
          type="button"
          class="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
          :disabled="busy"
          :aria-label="t('bookorbitpp.notebook.entry.trash')"
          :title="t('bookorbitpp.notebook.entry.trash')"
          data-testid="journal-trash"
          @click="handleTrash"
        >
          <Trash2 :size="14" />
        </button>
      </template>
    </div>
  </article>
</template>
