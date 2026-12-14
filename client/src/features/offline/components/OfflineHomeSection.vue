<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { ChevronRight } from '@lucide/vue'
import OfflineBookCard from './OfflineBookCard.vue'
import { useOfflineDownloads } from '../composables/useOfflineDownloads'
import { continueFromDownloads, sortDownloads } from '../lib/offline-display'

const SHELF_SIZE = 12

/**
 * Home's shelf of downloaded books: the ones being read or listened to, most recently opened
 * first, or the latest downloads when none is started. Works with no server; renders nothing
 * while nothing is downloaded.
 */
const { t } = useI18n()
const { records } = useOfflineDownloads()

const complete = computed(() => records.value.filter((record) => record.status === 'complete'))
const inProgress = computed(() => continueFromDownloads(complete.value, SHELF_SIZE))
const shelf = computed(() => (inProgress.value.length > 0 ? inProgress.value : sortDownloads(complete.value, 'recent').slice(0, SHELF_SIZE)))
const title = computed(() => (inProgress.value.length > 0 ? t('bookorbitpp.offline.home.continue') : t('bookorbitpp.offline.home.recent')))
</script>

<template>
  <section v-if="shelf.length > 0" class="flex flex-col gap-3" data-test="offline-home">
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-base font-semibold text-foreground">{{ title }}</h2>
      <RouterLink :to="{ name: 'offline-downloads' }" class="inline-flex items-center gap-0.5 text-sm text-muted-foreground hover:text-foreground">
        {{ t('bookorbitpp.offline.home.seeAll') }}
        <ChevronRight :size="16" aria-hidden="true" />
      </RouterLink>
    </div>
    <ul class="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
      <li v-for="record in shelf" :key="record.id" class="w-28 shrink-0 snap-start sm:w-32">
        <OfflineBookCard :record="record" />
      </li>
    </ul>
  </section>
</template>
