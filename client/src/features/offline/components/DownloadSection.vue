<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import DownloadRow from './DownloadRow.vue'
import type { DownloadProgress } from '../composables/useOfflineDownloads'
import type { OfflineDownloadRecord } from '../lib/offline-records'

/** Rows rendered before "Show more"; a large set of downloads never renders all at once. */
const PAGE_SIZE = 40

const props = defineProps<{
  section: string
  title: string
  records: readonly OfflineDownloadRecord[]
  progress: Record<string, DownloadProgress>
  /** A label for the action on the whole section, such as "Cancel all". */
  bulkLabel?: string | null
  bulkDestructive?: boolean
}>()

const emit = defineEmits<{
  open: [record: OfflineDownloadRecord]
  cancel: [record: OfflineDownloadRecord]
  retry: [record: OfflineDownloadRecord]
  remove: [record: OfflineDownloadRecord]
  bulk: [section: string]
}>()

const { t } = useI18n()
const headingId = useId()
const shown = ref(PAGE_SIZE)

const visible = computed(() => props.records.slice(0, shown.value))
const hiddenCount = computed(() => Math.max(0, props.records.length - shown.value))

watch(
  () => props.records.length,
  (length) => {
    if (length <= PAGE_SIZE) shown.value = PAGE_SIZE
  },
)

function handleOpen(record: OfflineDownloadRecord) {
  emit('open', record)
}

function handleCancel(record: OfflineDownloadRecord) {
  emit('cancel', record)
}

function handleRetry(record: OfflineDownloadRecord) {
  emit('retry', record)
}

function handleRemove(record: OfflineDownloadRecord) {
  emit('remove', record)
}

function handleBulk() {
  emit('bulk', props.section)
}

function handleShowMore() {
  shown.value += PAGE_SIZE
}
</script>

<template>
  <section class="flex flex-col gap-2" :aria-labelledby="headingId" :data-section="section">
    <div class="flex items-center justify-between gap-2">
      <h2 :id="headingId" class="text-sm font-semibold text-foreground">
        {{ title }}
        <span class="ms-1 font-normal text-muted-foreground">{{ records.length }}</span>
      </h2>
      <Button v-if="bulkLabel" size="sm" :variant="bulkDestructive ? 'destructive-ghost' : 'ghost'" data-test="section-bulk" @click="handleBulk">
        {{ bulkLabel }}
      </Button>
    </div>
    <ul class="flex flex-col gap-2">
      <DownloadRow
        v-for="record in visible"
        :key="record.id"
        :record="record"
        :progress="progress[record.id] ?? null"
        @open="handleOpen"
        @cancel="handleCancel"
        @retry="handleRetry"
        @remove="handleRemove"
      />
    </ul>
    <Button v-if="hiddenCount > 0" variant="outline" size="sm" class="self-center" @click="handleShowMore">
      {{ t('bookorbitpp.offline.actions.showMore', { count: hiddenCount }) }}
    </Button>
  </section>
</template>
