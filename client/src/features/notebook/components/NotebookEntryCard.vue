<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { Bookmark, BookOpen, Highlighter, NotebookPen, Pencil, Star, Trash2, TriangleAlert } from '@lucide/vue'
import type { NotebookBookLabel, NotebookEntry } from '@bookorbit/types'
import { formatDate, formatNumber } from '@/i18n/formatters'
import AnnotationBookThumb from '@/features/annotations/components/AnnotationBookThumb.vue'
import { annotationSourceKey } from '@/features/annotations/lib/source-label'
import { useAnnotationColorNames } from '@/features/annotations/composables/useAnnotationColorNames'
import PersonalRatingStars from '@/features/book/components/PersonalRatingStars.vue'
import { formatAudioPosition } from '../lib/notebook-dates'
import { notebookBookLocation } from '../lib/notebook-routes'

const props = withDefaults(
  defineProps<{
    entry: NotebookEntry
    book?: NotebookBookLabel
    /** False on a page that is already about one book. */
    showBook?: boolean
    readerLocation?: RouteLocationRaw | null
    canTrash?: boolean
    canEdit?: boolean
    busy?: boolean
    /** The first row of a list draws no rule above it. */
    first?: boolean
  }>(),
  { book: undefined, showBook: true, readerLocation: null, canTrash: false, canEdit: false, busy: false, first: false },
)

const emit = defineEmits<{ trash: [entry: NotebookEntry]; edit: [entry: NotebookEntry] }>()

const { t } = useI18n()
const colorNames = useAnnotationColorNames()

const KIND_ICONS = { highlight: Highlighter, journal: NotebookPen, bookmark: Bookmark, review: Star }

const kindIcon = computed(() => KIND_ICONS[props.entry.kind])
const kindLabel = computed(() => t(`bookorbitpp.notebook.kindSingular.${props.entry.kind}`))
const written = computed(() => formatDate(new Date(props.entry.createdAt), { day: 'numeric', month: 'short', year: 'numeric' }))
const edited = computed(() => props.entry.kind !== 'review' && props.entry.updatedAt.slice(0, 16) !== props.entry.createdAt.slice(0, 16))
const bookTitle = computed(() => props.book?.title ?? t('bookorbitpp.notebook.entry.unknownBook'))
const bookLink = computed(() => notebookBookLocation(props.entry.bookId))

const accent = computed(() => (props.entry.kind === 'highlight' ? props.entry.color : null))
const colorLabel = computed(() => (props.entry.kind === 'highlight' ? colorNames.displayName(props.entry.color, t) : null))
const chapter = computed(() => (props.entry.kind === 'highlight' || props.entry.kind === 'journal' ? props.entry.chapterTitle : null))
const starred = computed(() => props.entry.kind === 'highlight' && props.entry.starredAt != null)
const approximate = computed(() => props.entry.kind === 'highlight' && props.entry.positionStatus != null && props.entry.positionStatus !== 'exact')

const position = computed(() => {
  const entry = props.entry
  if (entry.kind === 'journal' && entry.positionPercent != null) {
    return t('bookorbitpp.notebook.entry.percent', { percent: formatNumber(Math.round(entry.positionPercent)) })
  }
  if ((entry.kind === 'journal' || entry.kind === 'bookmark') && entry.positionSeconds != null) {
    return t('bookorbitpp.notebook.entry.audioPosition', { time: formatAudioPosition(entry.positionSeconds) })
  }
  return null
})

const origin = computed(() => (props.entry.kind === 'highlight' && props.entry.origin !== 'web' ? t(annotationSourceKey(props.entry.origin)) : null))

function handleTrash() {
  emit('trash', props.entry)
}

function handleEdit() {
  emit('edit', props.entry)
}
</script>

<template>
  <article
    class="group grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 py-3.5 sm:grid-cols-[2rem_minmax(0,1fr)]"
    :class="first ? '' : 'border-t border-border/50'"
  >
    <span
      class="mt-0.5 grid size-7 place-items-center rounded-md border border-border bg-muted/60 text-muted-foreground sm:size-8"
      :title="kindLabel"
      aria-hidden="true"
    >
      <component :is="kindIcon" :size="14" />
    </span>

    <div class="min-w-0">
      <div class="flex min-h-5 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
        <span class="font-semibold text-foreground">{{ kindLabel }}</span>
        <span aria-hidden="true">&middot;</span>
        <time :datetime="entry.createdAt">{{ written }}</time>
        <span v-if="edited" class="italic">{{ t('bookorbitpp.notebook.entry.edited') }}</span>
        <span v-if="chapter" class="max-w-full truncate">&middot; {{ chapter }}</span>
        <span v-if="position">&middot; {{ position }}</span>
        <span v-if="origin">&middot; {{ origin }}</span>
        <span v-if="colorLabel" class="inline-flex items-center gap-1">
          <span class="size-2 rounded-full" :style="{ backgroundColor: accent ?? undefined }" aria-hidden="true" />
          {{ colorLabel }}
        </span>
        <Star v-if="starred" :size="12" class="fill-current text-[var(--pill-warning)]" :aria-label="t('bookorbitpp.notebook.entry.starred')" />
        <span v-if="approximate" class="inline-flex items-center gap-1 text-[var(--pill-repaired)]">
          <TriangleAlert :size="11" aria-hidden="true" />
          {{ t('bookorbitpp.notebook.entry.approximate') }}
        </span>
      </div>

      <div class="mt-1.5">
        <template v-if="entry.kind === 'highlight'">
          <blockquote class="border-l-[3px] pl-3" :style="{ borderColor: accent ?? undefined }">
            <p v-if="entry.text" class="whitespace-pre-line text-[15px] leading-relaxed text-foreground">{{ entry.text }}</p>
            <p v-else class="text-sm italic text-muted-foreground">{{ t('bookorbitpp.notebook.entry.noText') }}</p>
          </blockquote>
          <div v-if="entry.note" class="mt-2 rounded-md bg-muted/50 px-3 py-2">
            <span class="block text-[10px] font-bold uppercase tracking-[0.12em] text-primary">{{ t('bookorbitpp.notebook.entry.note') }}</span>
            <p class="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-foreground">{{ entry.note }}</p>
          </div>
        </template>

        <template v-else-if="entry.kind === 'journal'">
          <blockquote v-if="entry.quote" class="mb-2 border-l-[3px] border-border pl-3 text-sm italic leading-relaxed text-muted-foreground">
            {{ entry.quote }}
          </blockquote>
          <p class="whitespace-pre-line text-[15px] leading-relaxed text-foreground">{{ entry.body }}</p>
        </template>

        <template v-else-if="entry.kind === 'bookmark'">
          <p class="text-[15px] font-medium leading-relaxed text-foreground">{{ entry.title }}</p>
          <p v-if="entry.note" class="mt-1 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{{ entry.note }}</p>
        </template>

        <template v-else>
          <PersonalRatingStars :rating="entry.rating" :size="13" />
          <p v-if="entry.body" class="mt-1.5 whitespace-pre-line text-[15px] leading-relaxed text-foreground">{{ entry.body }}</p>
        </template>
      </div>

      <div class="mt-2.5 flex flex-wrap items-center gap-2">
        <RouterLink
          v-if="showBook"
          :to="bookLink"
          class="flex min-w-0 max-w-full items-center gap-2 rounded-md pr-2 transition-colors hover:text-primary"
          data-testid="entry-book-link"
        >
          <AnnotationBookThumb :book-id="entry.bookId" :title="bookTitle" class="h-[33px] w-[22px]" />
          <span class="flex min-w-0 flex-col">
            <span class="truncate text-xs font-semibold text-foreground">{{ bookTitle }}</span>
            <span v-if="book?.author" class="truncate text-[11px] text-muted-foreground">{{ book.author }}</span>
          </span>
        </RouterLink>

        <div
          class="ml-auto flex items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:focus-within:opacity-100 sm:group-hover:opacity-100 pointer-coarse:opacity-100"
        >
          <RouterLink
            v-if="readerLocation"
            :to="readerLocation"
            class="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
            :aria-label="t('bookorbitpp.notebook.entry.openInReader')"
            :title="t('bookorbitpp.notebook.entry.openInReader')"
          >
            <BookOpen :size="15" />
          </RouterLink>
          <button
            v-if="canEdit"
            type="button"
            class="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-primary disabled:opacity-50"
            :disabled="busy"
            :aria-label="t('bookorbitpp.notebook.entry.edit')"
            :title="t('bookorbitpp.notebook.entry.edit')"
            @click="handleEdit"
          >
            <Pencil :size="14" />
          </button>
          <button
            v-if="canTrash"
            type="button"
            class="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
            :disabled="busy"
            :aria-label="t('bookorbitpp.notebook.entry.trash')"
            :title="t('bookorbitpp.notebook.entry.trash')"
            data-testid="entry-trash"
            @click="handleTrash"
          >
            <Trash2 :size="14" />
          </button>
        </div>
      </div>
    </div>
  </article>
</template>
