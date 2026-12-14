<script setup lang="ts">
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, Search } from '@lucide/vue'
import { Input } from '@/components/ui/input'
import PageBookOption from './PageBookOption.vue'
import { usePageBookChoices } from '../composables/usePageBookChoices'
import type { PageBook } from '../lib/pageBook'

const emit = defineEmits<{ pick: [book: PageBook] }>()

const { t } = useI18n()
const { query, searching, searchPending, searchFailed, results, recent, recentLoading, recentFailed, loadRecent, search } = usePageBookChoices()

function handleInput(value: string | number): void {
  search(String(value))
}

function handlePick(book: PageBook | null): void {
  if (book) emit('pick', book)
}

onMounted(loadRecent)
</script>

<template>
  <section class="space-y-3">
    <h2 class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.cameraScan.page.chooseBook') }}</h2>

    <div class="relative">
      <Search class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input
        :model-value="query"
        type="search"
        class="ps-9"
        :placeholder="t('bookorbitpp.cameraScan.page.searchPlaceholder')"
        :aria-label="t('bookorbitpp.cameraScan.page.searchPlaceholder')"
        @update:model-value="handleInput"
      />
    </div>

    <template v-if="searching">
      <p v-if="searchPending" class="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 class="size-4 animate-spin" aria-hidden="true" />
        {{ t('common.loading') }}
      </p>
      <p v-else-if="searchFailed" class="text-sm text-destructive" role="alert">{{ t('bookorbitpp.cameraScan.page.searchFailed') }}</p>
      <p v-else-if="results.length === 0" class="text-sm text-muted-foreground">{{ t('bookorbitpp.cameraScan.page.noResults') }}</p>
      <ul v-else class="space-y-2">
        <PageBookOption
          v-for="option in results"
          :key="option.card.id"
          :book-id="option.card.id"
          :title="option.card.title"
          :authors="option.card.authors"
          :has-cover="option.card.hasCover"
          :cover-version="option.card.coverVersion"
          :selectable="option.book !== null"
          @select="handlePick(option.book)"
        />
      </ul>
    </template>

    <template v-else>
      <h3 class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{{ t('bookorbitpp.cameraScan.page.recent') }}</h3>
      <p v-if="recentLoading" class="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 class="size-4 animate-spin" aria-hidden="true" />
        {{ t('common.loading') }}
      </p>
      <p v-else-if="recentFailed" class="text-sm text-destructive" role="alert">{{ t('bookorbitpp.cameraScan.page.recentFailed') }}</p>
      <p v-else-if="recent.length === 0" class="text-sm text-muted-foreground">{{ t('bookorbitpp.cameraScan.page.noRecent') }}</p>
      <ul v-else class="space-y-2">
        <PageBookOption
          v-for="book in recent"
          :key="book.bookId"
          :book-id="book.bookId"
          :title="book.title"
          :authors="book.authors"
          :has-cover="book.hasCover"
          :cover-version="book.coverVersion"
          selectable
          @select="handlePick(book)"
        />
      </ul>
    </template>
  </section>
</template>
