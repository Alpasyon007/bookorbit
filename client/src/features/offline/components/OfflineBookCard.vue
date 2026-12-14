<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { Headphones } from '@lucide/vue'
import BookCoverPlaceholder from '@/features/book/components/BookCoverPlaceholder.vue'
import { useOfflineCover } from '../composables/useOfflineCover'
import { readerRouteFor, readingPercent } from '../lib/offline-display'
import type { OfflineDownloadRecord } from '../lib/offline-records'

const props = defineProps<{ record: OfflineDownloadRecord }>()

const { t } = useI18n()
const cover = useOfflineCover(() => props.record.coverUrl)
const coverFailed = ref(false)
watch(cover, () => {
  coverFailed.value = false
})

const isAudio = computed(() => props.record.kind === 'audiobook')
const percent = computed(() => readingPercent(props.record))
const authorsLabel = computed(() => props.record.authors.join(', '))
const accessibleLabel = computed(() => {
  const action = isAudio.value ? t('bookorbitpp.offline.actions.listen') : t('bookorbitpp.offline.actions.read')
  return `${action}: ${props.record.title}`
})

function handleCoverError() {
  coverFailed.value = true
}
</script>

<template>
  <RouterLink
    :to="readerRouteFor(record)"
    :aria-label="accessibleLabel"
    class="group flex min-w-0 flex-col gap-1.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <div class="relative aspect-[2/3] w-full overflow-hidden rounded-sm bg-muted shadow-xs">
      <img
        v-if="cover && !coverFailed"
        :src="cover"
        alt=""
        class="size-full transition-transform duration-200 group-hover:scale-[1.02]"
        :class="isAudio ? 'object-contain' : 'object-cover'"
        loading="lazy"
        @error="handleCoverError"
      />
      <BookCoverPlaceholder
        v-else
        :title="record.title"
        :author-line="record.authors.join(', ')"
        :authors="record.authors"
        :series-name="record.seriesName"
        :is-audio="isAudio"
        :seed="record.title || String(record.bookId)"
      />
      <span v-if="isAudio && cover && !coverFailed" class="absolute end-1 top-1 rounded-full bg-background/85 p-1 text-foreground" aria-hidden="true">
        <Headphones :size="12" />
      </span>
      <div v-if="percent !== null && percent > 0" class="absolute inset-x-0 bottom-0 h-1 bg-background/60" aria-hidden="true">
        <div class="h-full bg-primary" :style="{ width: `${percent}%` }" />
      </div>
    </div>
    <p class="line-clamp-2 text-xs font-medium text-foreground">{{ record.title }}</p>
    <p v-if="authorsLabel" class="-mt-1 truncate text-[11px] text-muted-foreground">{{ authorsLabel }}</p>
  </RouterLink>
</template>
