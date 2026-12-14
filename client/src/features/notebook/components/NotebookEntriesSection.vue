<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { refDebounced } from '@vueuse/core'
import { Search, Star, X } from '@lucide/vue'
import { toast } from 'vue-sonner'
import {
  NOTEBOOK_SEARCH_MAX_LENGTH,
  NOTEBOOK_SORTS,
  type NotebookEntry,
  type NotebookEntryKind,
  type NotebookOverview,
  type NotebookSort,
} from '@bookorbit/types'
import { useDisplaySettings } from '@/composables/useDisplaySettings'
import { errorMessage } from '@/lib/api-json'
import { isTrashableEntry, restoreNotebookEntry, trashNotebookEntry, type TrashableNotebookEntry } from '../api/entry-trash.api'
import type { NotebookFilterParams } from '../api/notebook.api'
import { useNotebookEntries } from '../composables/useNotebookEntries'
import { useNotebookOverview } from '../composables/useNotebookOverview'
import { notebookEntryKey, notebookReaderLocation, type NotebookKindFilter } from '../lib/notebook-entry'
import { isNotebookUnavailable } from '../lib/notebook-errors'
import NotebookEntryCard from './NotebookEntryCard.vue'
import NotebookKindChips from './NotebookKindChips.vue'
import NotebookState from './NotebookState.vue'
import NotebookVirtualList from './NotebookVirtualList.vue'

const props = withDefaults(
  defineProps<{
    bookId?: number
    /** Pins the stream to these kinds and hides the kind chips. */
    fixedKinds?: NotebookEntryKind[]
    /** Pins the stream to entries that carry a note. */
    hasNote?: boolean
    showBook?: boolean
    /**
     * The unfiltered counts the page already holds (null while they load), reused while no filter
     * narrows them. Left out, the section asks for its own.
     */
    baseOverview?: NotebookOverview | null
    emptyTitle?: string
    emptyBody?: string
  }>(),
  { bookId: undefined, fixedKinds: undefined, hasNote: false, showBook: true, baseOverview: undefined, emptyTitle: undefined, emptyBody: undefined },
)

const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const { openHighlightsInPeek } = useDisplaySettings()

const search = ref('')
const debouncedSearch = refDebounced(search, 300)
const kind = ref<NotebookKindFilter>('all')
const sort = ref<NotebookSort>('newest')
const starred = ref(false)
const busyKeys = ref<Set<string>>(new Set())

const query = computed(() => debouncedSearch.value.trim() || undefined)

const filterParams = computed<NotebookFilterParams>(() => ({
  bookId: props.bookId,
  hasNote: props.hasNote || undefined,
  starred: starred.value || undefined,
  q: query.value,
}))

const narrowed = computed(() => Boolean(query.value || starred.value || props.hasNote))

const kinds = computed<NotebookEntryKind[] | undefined>(() => props.fixedKinds ?? (kind.value === 'all' ? undefined : [kind.value]))

const stream = useNotebookEntries(() => ({ ...filterParams.value, kinds: kinds.value, sort: sort.value }))
const hasBase = computed(() => props.baseOverview !== undefined)
// Pinned kinds hide the chips, so only a free stream needs counts of its own.
const own = useNotebookOverview(() => (props.fixedKinds || (hasBase.value && !narrowed.value) ? null : filterParams.value))

const overview = computed(() => own.overview.value ?? (narrowed.value ? null : (props.baseOverview ?? null)))
const sortOptions = computed(() => NOTEBOOK_SORTS.map((value) => ({ value, label: t(`bookorbitpp.notebook.sort.${value}`) })))
const filtered = computed(() => Boolean(query.value || starred.value || (!props.fixedKinds && kind.value !== 'all')))
const unavailable = computed(() => isNotebookUnavailable(stream.error.value))
const showInitialLoading = computed(() => stream.loading.value && stream.items.value.length === 0)

function readerLocationFor(entry: NotebookEntry) {
  return notebookReaderLocation(entry, stream.bookOf(entry), { peek: openHighlightsInPeek.value })
}

function isBusy(entry: NotebookEntry): boolean {
  return busyKeys.value.has(notebookEntryKey(entry))
}

function setBusy(key: string, busy: boolean) {
  const next = new Set(busyKeys.value)
  if (busy) next.add(key)
  else next.delete(key)
  busyKeys.value = next
}

function handleSort(event: Event) {
  sort.value = (event.target as HTMLSelectElement).value as NotebookSort
}

function handleToggleStarred() {
  starred.value = !starred.value
}

function handleClearSearch() {
  search.value = ''
}

function handleRetry() {
  void stream.reload()
}

function handleLoadMore() {
  void stream.loadMore()
}

async function handleUndo(entry: TrashableNotebookEntry) {
  try {
    await restoreNotebookEntry(entry)
    toast.success(t('bookorbitpp.notebook.trash.restored'))
    void stream.reload()
    void own.reload()
    emit('changed')
  } catch (reason) {
    toast.error(errorMessage(reason, 'bookorbitpp.notebook.trash.errors.restore'))
  }
}

async function handleTrash(entry: NotebookEntry) {
  if (!isTrashableEntry(entry)) return
  const key = notebookEntryKey(entry)
  const index = stream.indexOf(key)
  setBusy(key, true)
  stream.remove(key)
  try {
    await trashNotebookEntry(entry)
    toast.success(t('bookorbitpp.notebook.entry.trashed'), {
      action: { label: t('bookorbitpp.notebook.entry.undo'), onClick: () => void handleUndo(entry) },
    })
    void own.reload()
    emit('changed')
  } catch (reason) {
    stream.insertAt(index, entry)
    toast.error(errorMessage(reason, 'bookorbitpp.notebook.trash.errors.trash'))
  } finally {
    setBusy(key, false)
  }
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3">
    <div class="flex flex-col gap-2.5">
      <div class="flex flex-wrap items-center gap-2">
        <label class="relative min-w-0 flex-1 basis-56">
          <span class="sr-only">{{ t('bookorbitpp.notebook.search.entries') }}</span>
          <Search :size="14" class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            v-model="search"
            type="search"
            :maxlength="NOTEBOOK_SEARCH_MAX_LENGTH"
            :placeholder="t('bookorbitpp.notebook.search.entries')"
            class="h-9 w-full rounded-md border border-input bg-background pl-8 pr-8 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            data-testid="entries-search"
          />
          <button
            v-if="search"
            type="button"
            class="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            :aria-label="t('bookorbitpp.notebook.search.clear')"
            @click="handleClearSearch"
          >
            <X :size="13" />
          </button>
        </label>
        <button
          v-if="!fixedKinds || fixedKinds.includes('highlight')"
          type="button"
          class="inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors"
          :class="
            starred ? 'border-primary/50 bg-primary/15 text-foreground' : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
          "
          :aria-pressed="starred"
          data-testid="entries-starred"
          @click="handleToggleStarred"
        >
          <Star :size="13" :class="starred ? 'fill-current text-[var(--pill-warning)]' : ''" />
          {{ t('bookorbitpp.notebook.filters.starred') }}
        </button>
        <label class="inline-flex h-9 items-center gap-2 text-xs text-muted-foreground">
          <span class="max-sm:sr-only">{{ t('bookorbitpp.notebook.sort.label') }}</span>
          <select
            :value="sort"
            class="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            data-testid="entries-sort"
            @change="handleSort"
          >
            <option v-for="option in sortOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
        </label>
      </div>
      <NotebookKindChips v-if="!fixedKinds" v-model="kind" :overview="overview" />
    </div>

    <NotebookState v-if="showInitialLoading" state="loading" />
    <NotebookState v-else-if="unavailable" state="unavailable" />
    <NotebookState v-else-if="stream.error.value && stream.items.value.length === 0" state="error" @retry="handleRetry" />
    <NotebookState
      v-else-if="stream.loaded.value && stream.items.value.length === 0"
      state="empty"
      :title="filtered ? t('bookorbitpp.notebook.empty.filteredTitle') : emptyTitle"
      :body="filtered ? t('bookorbitpp.notebook.empty.filteredBody') : (emptyBody ?? t('bookorbitpp.notebook.empty.body'))"
    />
    <NotebookVirtualList
      v-else
      :items="stream.items.value"
      :key-of="notebookEntryKey"
      :has-more="stream.hasMore.value"
      :loading-more="stream.loadingMore.value"
      :estimate-size="150"
      @load-more="handleLoadMore"
    >
      <template #default="{ item, index }">
        <NotebookEntryCard
          :entry="item"
          :first="index === 0"
          :book="stream.bookOf(item)"
          :show-book="showBook"
          :reader-location="readerLocationFor(item)"
          :can-trash="isTrashableEntry(item)"
          :busy="isBusy(item)"
          @trash="handleTrash"
        />
      </template>
    </NotebookVirtualList>
  </section>
</template>
