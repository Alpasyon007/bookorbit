<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Download, Search } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import OfflineBookCard from './OfflineBookCard.vue'
import { useOfflineDownloads } from '../composables/useOfflineDownloads'
import { matchesDownloadQuery, sortDownloads } from '../lib/offline-display'

/** Covers rendered before "Show more"; the grid never mounts every download at once. */
const PAGE_SIZE = 60

/** Every downloaded book as a cover grid with an offline search over titles, authors and series. */
const { t } = useI18n()
const { records, loaded } = useOfflineDownloads()
const query = ref('')
const shown = ref(PAGE_SIZE)

const complete = computed(() => records.value.filter((record) => record.status === 'complete'))
const matching = computed(() =>
  sortDownloads(
    complete.value.filter((record) => matchesDownloadQuery(record, query.value)),
    'recent',
  ),
)
const visible = computed(() => matching.value.slice(0, shown.value))
const hiddenCount = computed(() => Math.max(0, matching.value.length - shown.value))
const countLabel = computed(() => t('bookorbitpp.offline.count', { count: complete.value.length }))
const noMatchLabel = computed(() => t('bookorbitpp.offline.search.noMatch', { query: query.value.trim() }))

watch(query, () => {
  shown.value = PAGE_SIZE
})

function handleShowMore() {
  shown.value += PAGE_SIZE
}
</script>

<template>
  <section class="flex flex-col gap-4" data-test="offline-library">
    <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p v-if="complete.length > 0" class="text-sm text-muted-foreground">{{ countLabel }}</p>
      <div v-if="complete.length > 0" class="relative w-full sm:max-w-xs">
        <Search :size="16" class="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          v-model="query"
          type="search"
          class="ps-9"
          :placeholder="t('bookorbitpp.offline.search.placeholder')"
          :aria-label="t('bookorbitpp.offline.search.label')"
          data-test="offline-library-search"
        />
      </div>
    </div>

    <ul v-if="visible.length > 0" class="grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8">
      <li v-for="record in visible" :key="record.id">
        <OfflineBookCard :record="record" />
      </li>
    </ul>
    <Button v-if="hiddenCount > 0" variant="outline" size="sm" class="self-center" @click="handleShowMore">
      {{ t('bookorbitpp.offline.actions.showMore', { count: hiddenCount }) }}
    </Button>

    <p v-if="complete.length > 0 && matching.length === 0" class="py-6 text-center text-sm text-muted-foreground" role="status">{{ noMatchLabel }}</p>
    <div
      v-else-if="complete.length === 0 && loaded"
      class="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-12 text-center"
    >
      <Download :size="28" class="text-muted-foreground" aria-hidden="true" />
      <p class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.offline.emptyTitle') }}</p>
      <p class="max-w-sm text-sm text-muted-foreground">{{ t('bookorbitpp.offline.emptyBody') }}</p>
    </div>
  </section>
</template>
