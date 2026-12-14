<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { refDebounced } from '@vueuse/core'
import { Library, Search } from '@lucide/vue'
import { NOTEBOOK_SEARCH_MAX_LENGTH, type NotebookBookRow as NotebookBookRowData } from '@bookorbit/types'
import { useNotebookBooks } from '../composables/useNotebookBooks'
import { isNotebookUnavailable } from '../lib/notebook-errors'
import NotebookBookRow from './NotebookBookRow.vue'
import NotebookState from './NotebookState.vue'
import NotebookVirtualList from './NotebookVirtualList.vue'

const { t } = useI18n()

const search = ref('')
const debouncedSearch = refDebounced(search, 300)
const query = computed(() => debouncedSearch.value.trim())

const books = useNotebookBooks(() => query.value)

const unavailable = computed(() => isNotebookUnavailable(books.error.value))
const showInitialLoading = computed(() => books.loading.value && books.items.value.length === 0)

function keyOf(row: NotebookBookRowData): string {
  return String(row.book.id)
}

function handleRetry() {
  void books.reload()
}

function handleLoadMore() {
  void books.loadMore()
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3">
    <label class="relative max-w-md">
      <span class="sr-only">{{ t('bookorbitpp.notebook.search.books') }}</span>
      <Search :size="14" class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        v-model="search"
        type="search"
        :maxlength="NOTEBOOK_SEARCH_MAX_LENGTH"
        :placeholder="t('bookorbitpp.notebook.search.books')"
        class="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        data-testid="books-search"
      />
    </label>

    <NotebookState v-if="showInitialLoading" state="loading" />
    <NotebookState v-else-if="unavailable" state="unavailable" />
    <NotebookState v-else-if="books.error.value && books.items.value.length === 0" state="error" @retry="handleRetry" />
    <NotebookState
      v-else-if="books.loaded.value && books.items.value.length === 0"
      state="empty"
      :icon="Library"
      :title="query ? t('bookorbitpp.notebook.empty.filteredTitle') : t('bookorbitpp.notebook.empty.booksTitle')"
      :body="query ? t('bookorbitpp.notebook.empty.filteredBody') : t('bookorbitpp.notebook.empty.booksBody')"
    />
    <div v-else class="rounded-xl border border-border bg-card px-2 sm:px-3">
      <NotebookVirtualList
        :items="books.items.value"
        :key-of="keyOf"
        :has-more="books.hasMore.value"
        :loading-more="books.loadingMore.value"
        :estimate-size="128"
        @load-more="handleLoadMore"
      >
        <template #default="{ item, index }">
          <NotebookBookRow :row="item" :first="index === 0" />
        </template>
      </NotebookVirtualList>
    </div>
  </section>
</template>
