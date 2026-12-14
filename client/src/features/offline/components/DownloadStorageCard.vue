<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { HardDrive } from '@lucide/vue'
import { formatBytes } from '@/lib/formatting'
import type { DownloadStorageSummary } from '../composables/useOfflineDownloads'

const props = defineProps<{
  storage: DownloadStorageSummary
  /** A note on whether the browser may clear downloads; null where it does not apply. */
  note?: string | null
}>()

const { t } = useI18n()

/** The bar spans used plus free space, so it shows how full the device is, not just the split. */
const capacity = computed(() => props.storage.usedBytes + (props.storage.freeBytes ?? 0))
const readingShare = computed(() => share(props.storage.readingBytes))
const listeningShare = computed(() => share(props.storage.listeningBytes))
const usedLabel = computed(() => t('bookorbitpp.offline.storage.used', { size: formatBytes(props.storage.usedBytes) }))
const freeLabel = computed(() =>
  props.storage.freeBytes === null ? null : t('bookorbitpp.offline.storage.free', { size: formatBytes(props.storage.freeBytes) }),
)
const readingLabel = computed(() => t('bookorbitpp.offline.storage.reading', { size: formatBytes(props.storage.readingBytes) }))
const listeningLabel = computed(() => t('bookorbitpp.offline.storage.listening', { size: formatBytes(props.storage.listeningBytes) }))

function share(bytes: number): number {
  const total = capacity.value > 0 ? capacity.value : props.storage.usedBytes
  if (total <= 0 || bytes <= 0) return 0
  // A sliver stays visible however small the part.
  return Math.max(1, Math.min(100, (bytes / total) * 100))
}
</script>

<template>
  <section class="flex flex-col gap-2 rounded-lg border border-border bg-card p-3 text-card-foreground" data-test="download-storage">
    <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <p class="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
        <HardDrive :size="16" class="text-muted-foreground" aria-hidden="true" />
        {{ usedLabel }}
      </p>
      <p v-if="freeLabel" class="text-xs text-muted-foreground">{{ freeLabel }}</p>
    </div>
    <div class="flex h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
      <div class="h-full bg-primary" :style="{ width: `${readingShare}%` }" />
      <div class="h-full bg-primary/50" :style="{ width: `${listeningShare}%` }" />
    </div>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span class="inline-flex items-center gap-1.5">
        <span class="size-2 rounded-full bg-primary" aria-hidden="true" />
        {{ readingLabel }}
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span class="size-2 rounded-full bg-primary/50" aria-hidden="true" />
        {{ listeningLabel }}
      </span>
      <span v-if="note">{{ note }}</span>
    </div>
  </section>
</template>
