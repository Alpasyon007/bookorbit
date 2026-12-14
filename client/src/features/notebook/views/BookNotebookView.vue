<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { BookOpen, BookX, NotebookPen } from '@lucide/vue'
import type { BookDetail } from '@bookorbit/types'
import PageTitleRow from '@/components/page-header/PageTitleRow.vue'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/i18n/formatters'
import { useBookDetail } from '@/features/book/composables/useBookDetail'
import BookJournalPanel from '../components/BookJournalPanel.vue'
import BookReviewPanel from '../components/BookReviewPanel.vue'
import NotebookEntriesSection from '../components/NotebookEntriesSection.vue'
import NotebookSideRail from '../components/NotebookSideRail.vue'
import NotebookState from '../components/NotebookState.vue'
import { useNotebookOverview } from '../composables/useNotebookOverview'
import { readableFileOf } from '../lib/notebook-entry'
import { isNotebookUnavailable } from '../lib/notebook-errors'
import {
  BOOK_NOTEBOOK_SECTIONS,
  NOTEBOOK_BOOK_ROUTE,
  normalizeBookNotebookSection,
  notebookLocation,
  type BookNotebookSection,
} from '../lib/notebook-routes'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const book = useBookDetail()

const bookId = computed(() => {
  const raw = Array.isArray(route.params.bookId) ? route.params.bookId[0] : route.params.bookId
  const parsed = Number(raw)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
})
const section = computed(() => normalizeBookNotebookSection(route.query.section))

const overview = useNotebookOverview(() => (bookId.value === null ? null : { bookId: bookId.value }))
const unavailable = computed(() => isNotebookUnavailable(overview.error.value))

const detail = computed(() => book.detail.value)
const title = computed(() => detail.value?.title ?? t('bookorbitpp.notebook.book.title'))
const author = computed(() => detail.value?.authors.map((entry) => entry.name).join(', ') ?? '')
const readableFile = computed(() => readableFileOf(detail.value))
const bookLink = computed(() => (bookId.value === null ? null : { name: 'book-detail', params: { bookId: String(bookId.value) } }))
const libraryLink = notebookLocation()

const sectionCounts = computed<Partial<Record<BookNotebookSection, number>>>(() => {
  const counts = overview.overview.value
  if (!counts) return {}
  // The server's note count also takes in every journal entry and review; this tab holds only annotated marks.
  const notes = Math.max(0, counts.withNotes - counts.journal - counts.reviews)
  return { all: counts.total, highlights: counts.highlights, notes, bookmarks: counts.bookmarks, journal: counts.journal }
})

const tabs = computed(() =>
  BOOK_NOTEBOOK_SECTIONS.map((value) => ({
    value,
    label: t(`bookorbitpp.notebook.book.sections.${value}`),
    count: sectionCounts.value[value] ?? null,
  })),
)

function select(value: BookNotebookSection) {
  if (value === section.value || bookId.value === null) return
  const query = { ...route.query }
  if (value === 'all') delete query.section
  else query.section = value
  void router.replace({ name: NOTEBOOK_BOOK_ROUTE, params: { bookId: String(bookId.value) }, query })
}

function handleChanged() {
  void overview.reload()
}

function handleBookSaved(next: BookDetail) {
  book.detail.value = next
  void overview.reload()
}

watch(
  bookId,
  (id) => {
    if (id !== null) void book.fetch(id)
  },
  { immediate: true },
)

watch(book.mergedInto, (target) => {
  if (target !== null) void router.replace({ name: NOTEBOOK_BOOK_ROUTE, params: { bookId: String(target) }, query: route.query })
})
</script>

<template>
  <div class="flex w-full flex-col gap-4 pb-6 pt-2">
    <PageTitleRow :eyebrow="t('bookorbitpp.notebook.title')" :title="title" :icon="NotebookPen" heading-test-id="book-notebook-heading">
      <template v-if="author" #subtitle>
        <span class="truncate text-xs text-muted-foreground">{{ author }}</span>
      </template>
      <template #actions>
        <Button v-if="bookLink" as-child variant="outline" size="sm" class="gap-1.5">
          <RouterLink :to="bookLink">
            <BookOpen :size="13" />
            <span class="max-sm:sr-only">{{ t('bookorbitpp.notebook.book.openBook') }}</span>
          </RouterLink>
        </Button>
        <Button as-child variant="ghost" size="sm" class="gap-1.5 max-md:hidden">
          <RouterLink :to="libraryLink">
            <NotebookPen :size="13" />
            {{ t('bookorbitpp.notebook.book.libraryNotebook') }}
          </RouterLink>
        </Button>
      </template>
    </PageTitleRow>

    <NotebookState
      v-if="bookId === null || book.notFound.value"
      state="empty"
      :icon="BookX"
      :title="t('bookorbitpp.notebook.book.notFoundTitle')"
      :body="t('bookorbitpp.notebook.book.notFoundBody')"
    />
    <NotebookState v-else-if="unavailable" state="unavailable" />

    <template v-else>
      <nav
        class="-mx-1 flex gap-1 overflow-x-auto border-b border-border px-1 scrollbar-none"
        :aria-label="t('bookorbitpp.notebook.book.sectionsLabel')"
      >
        <button
          v-for="tab in tabs"
          :key="tab.value"
          type="button"
          class="-mb-px inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm font-medium transition-colors"
          :class="section === tab.value ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'"
          :aria-current="section === tab.value ? 'page' : undefined"
          :data-section="tab.value"
          @click="select(tab.value)"
        >
          {{ tab.label }}
          <span v-if="tab.count !== null" class="text-xs tabular-nums text-muted-foreground">{{ formatNumber(tab.count) }}</span>
        </button>
      </nav>

      <div class="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_19rem] xl:items-start">
        <div class="min-w-0">
          <BookJournalPanel v-if="section === 'journal'" :book-id="bookId" :readable-file="readableFile" @changed="handleChanged" />
          <template v-else-if="section === 'review'">
            <BookReviewPanel v-if="detail" :book="detail" @saved="handleBookSaved" />
            <NotebookState v-else-if="book.error.value" state="error" />
            <NotebookState v-else state="loading" />
          </template>
          <NotebookEntriesSection
            v-else-if="section === 'highlights'"
            :key="`highlights-${bookId}`"
            :book-id="bookId"
            :fixed-kinds="['highlight']"
            :show-book="false"
            :empty-title="t('bookorbitpp.notebook.book.empty.highlightsTitle')"
            :empty-body="t('bookorbitpp.notebook.book.empty.highlightsBody')"
            @changed="handleChanged"
          />
          <NotebookEntriesSection
            v-else-if="section === 'notes'"
            :key="`notes-${bookId}`"
            :book-id="bookId"
            :fixed-kinds="['highlight', 'bookmark']"
            has-note
            :show-book="false"
            :empty-title="t('bookorbitpp.notebook.book.empty.notesTitle')"
            :empty-body="t('bookorbitpp.notebook.book.empty.notesBody')"
            @changed="handleChanged"
          />
          <NotebookEntriesSection
            v-else-if="section === 'bookmarks'"
            :key="`bookmarks-${bookId}`"
            :book-id="bookId"
            :fixed-kinds="['bookmark']"
            :show-book="false"
            :empty-title="t('bookorbitpp.notebook.book.empty.bookmarksTitle')"
            :empty-body="t('bookorbitpp.notebook.book.empty.bookmarksBody')"
            @changed="handleChanged"
          />
          <NotebookEntriesSection
            v-else
            :key="`all-${bookId}`"
            :book-id="bookId"
            :show-book="false"
            :base-overview="overview.overview.value"
            :empty-title="t('bookorbitpp.notebook.book.empty.allTitle')"
            :empty-body="t('bookorbitpp.notebook.book.empty.allBody')"
            @changed="handleChanged"
          />
        </div>
        <NotebookSideRail
          v-if="overview.overview.value"
          class="hidden xl:sticky xl:top-2 xl:flex"
          :overview="overview.overview.value"
          :title="t('bookorbitpp.notebook.book.railTitle')"
        />
      </div>
    </template>
  </div>
</template>
