<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookOpen, Headphones, LoaderCircle, RotateCw, Trash2, X } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/formatting'
import BookCoverPlaceholder from '@/features/book/components/BookCoverPlaceholder.vue'
import { useOfflineCover } from '../composables/useOfflineCover'
import type { DownloadProgress } from '../composables/useOfflineDownloads'
import { downloadPercent, readingPercent } from '../lib/offline-display'
import { isInFlight, type OfflineDownloadRecord } from '../lib/offline-records'

const props = defineProps<{
  record: OfflineDownloadRecord
  progress?: DownloadProgress | null
}>()

const emit = defineEmits<{
  open: [record: OfflineDownloadRecord]
  cancel: [record: OfflineDownloadRecord]
  retry: [record: OfflineDownloadRecord]
  remove: [record: OfflineDownloadRecord]
}>()

const { t } = useI18n()
const cover = useOfflineCover(() => props.record.coverUrl)
const coverFailed = ref(false)
watch(cover, () => {
  coverFailed.value = false
})

const isAudio = computed(() => props.record.kind === 'audiobook')
const inFlight = computed(() => isInFlight(props.record.status))
const percent = computed(() => downloadPercent(props.record, props.progress))
const sizeLabel = computed(() => {
  const bytes = props.progress?.bytesDone ?? props.record.bytesDone
  return bytes > 0 ? formatBytes(bytes) : null
})
const authorsLabel = computed(() => props.record.authors.join(', '))
const readLabel = computed(() => {
  if (props.record.status !== 'complete') return null
  const value = readingPercent(props.record)
  if (value === null || value === 0) return null
  if (value >= 100) return t('bookorbitpp.offline.readingProgress.finished')
  return isAudio.value
    ? t('bookorbitpp.offline.readingProgress.listened', { percent: value })
    : t('bookorbitpp.offline.readingProgress.read', { percent: value })
})

const statusLabel = computed(() => {
  const { record, progress } = props
  if (record.status === 'downloading') {
    const total = progress?.bytesTotal ?? record.bytesTotal
    const itemsTotal = progress?.itemsTotal ?? record.itemsTotal
    if (!total && record.kind === 'comic') {
      return t('bookorbitpp.offline.status.downloadingItems', { done: progress?.itemsDone ?? record.itemsDone, total: itemsTotal })
    }
    return t('bookorbitpp.offline.status.downloading', { percent: percent.value })
  }
  if (record.status === 'failed') return record.failure ? t(`bookorbitpp.offline.failure.${record.failure}`) : t('bookorbitpp.offline.status.failed')
  return t(`bookorbitpp.offline.status.${record.status}`)
})

function handleCoverError() {
  coverFailed.value = true
}

function handleOpen() {
  emit('open', props.record)
}

function handleCancel() {
  emit('cancel', props.record)
}

function handleRetry() {
  emit('retry', props.record)
}

function handleRemove() {
  emit('remove', props.record)
}
</script>

<template>
  <li class="flex items-center gap-3 rounded-lg border border-border bg-card p-3 text-card-foreground sm:gap-4">
    <div class="relative shrink-0 overflow-hidden rounded-sm bg-muted" :class="isAudio ? 'size-12 sm:size-16' : 'h-18 w-12 sm:h-24 sm:w-16'">
      <img v-if="cover && !coverFailed" :src="cover" :alt="record.title" class="size-full object-cover" loading="lazy" @error="handleCoverError" />
      <BookCoverPlaceholder
        v-else
        :title="record.title"
        :author-line="record.authors.join(', ')"
        :authors="record.authors"
        :series-name="record.seriesName"
        :is-audio="isAudio"
        :seed="record.title || String(record.bookId)"
      />
    </div>

    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <p class="truncate text-sm font-semibold text-foreground">{{ record.title }}</p>
      <p v-if="authorsLabel" class="truncate text-xs text-muted-foreground">{{ authorsLabel }}</p>
      <p class="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        <span>{{ t(`bookorbitpp.offline.kind.${record.kind}`) }}</span>
        <span class="uppercase">{{ record.format }}</span>
        <span v-if="sizeLabel">{{ sizeLabel }}</span>
        <span v-if="readLabel" class="text-foreground">{{ readLabel }}</span>
      </p>
      <p
        v-if="record.status !== 'complete'"
        class="text-xs"
        :class="record.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'"
        role="status"
      >
        <LoaderCircle v-if="record.status === 'downloading'" :size="12" class="me-1 inline animate-spin align-[-2px]" aria-hidden="true" />{{
          statusLabel
        }}
      </p>
      <div
        v-if="inFlight"
        class="h-1 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        :aria-valuenow="percent"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div class="h-full rounded-full bg-primary transition-[width] duration-300" :style="{ width: `${percent}%` }" />
      </div>
    </div>

    <div class="flex shrink-0 items-center gap-1">
      <Button v-if="record.status === 'complete'" size="sm" @click="handleOpen">
        <Headphones v-if="isAudio" aria-hidden="true" />
        <BookOpen v-else aria-hidden="true" />
        <span class="max-sm:sr-only">{{ isAudio ? t('bookorbitpp.offline.actions.listen') : t('bookorbitpp.offline.actions.read') }}</span>
      </Button>
      <Button v-if="record.status === 'failed' && record.failure !== 'unsupported'" size="sm" variant="outline" @click="handleRetry">
        <RotateCw aria-hidden="true" />
        <span class="max-sm:sr-only">{{ t('bookorbitpp.offline.actions.retry') }}</span>
      </Button>
      <Button
        v-if="inFlight"
        size="icon-sm"
        variant="ghost"
        :aria-label="t('bookorbitpp.offline.actions.cancel')"
        :title="t('bookorbitpp.offline.actions.cancel')"
        @click="handleCancel"
      >
        <X aria-hidden="true" />
      </Button>
      <Button
        v-else
        size="icon-sm"
        variant="destructive-ghost"
        :aria-label="t('bookorbitpp.offline.actions.remove')"
        :title="t('bookorbitpp.offline.actions.remove')"
        @click="handleRemove"
      >
        <Trash2 aria-hidden="true" />
      </Button>
    </div>
  </li>
</template>
