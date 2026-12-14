<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { CircleCheck, Download, LoaderCircle } from '@lucide/vue'
import { READER_OPENABLE_FORMATS, type BookDetail } from '@bookorbit/types'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { bookFormatEntries, formatKeyName } from '@/features/book/lib/book-formats'
import { formatBytes } from '@/lib/formatting'
import { useOfflineDownloads } from '../composables/useOfflineDownloads'
import { useOfflineSync } from '../composables/useOfflineSync'
import { offlineKindOf } from '../lib/offline-download'
import { downloadPercent } from '../lib/offline-display'
import type { OfflineDownloadRecord } from '../lib/offline-records'

const props = defineProps<{ book: BookDetail }>()

interface Entry {
  key: string
  label: string
  fileId: number
  audio: boolean
  sizeBytes: number
  record: OfflineDownloadRecord | null
}

const { t } = useI18n()
const router = useRouter()
const downloads = useOfflineDownloads()
const { records, progress } = downloads
useOfflineSync()

const support = downloads.support()
const pendingRemoval = ref<Entry | null>(null)
const removing = ref(false)

const entries = computed<Entry[]>(() =>
  bookFormatEntries(props.book.files, props.book.formatPriority)
    .filter((entry) => {
      const format = entry.files[0]?.format?.toLowerCase()
      return !!format && READER_OPENABLE_FORMATS.has(format) && offlineKindOf(format) !== null
    })
    .map((entry) => {
      const fileId = entry.files[0]!.id
      const record = entry.audio
        ? (records.value.find((candidate) => candidate.bookId === props.book.id && candidate.kind === 'audiobook') ?? null)
        : (records.value.find((candidate) => candidate.bookId === props.book.id && candidate.fileId === fileId) ?? null)
      return {
        key: entry.key,
        label: entry.audio ? t('bookorbitpp.offline.kind.audiobook') : formatKeyName(entry.key),
        fileId,
        audio: entry.audio,
        sizeBytes: entry.sizeBytes,
        record,
      }
    }),
)

const inFlight = computed(() => entries.value.find((entry) => entry.record?.status === 'queued' || entry.record?.status === 'downloading') ?? null)
const anyComplete = computed(() => entries.value.some((entry) => entry.record?.status === 'complete'))
const triggerLabel = computed(() => {
  const running = inFlight.value?.record
  if (running) return t('bookorbitpp.offline.button.downloading', { percent: downloadPercent(running, progress.value[running.id]) })
  return anyComplete.value ? t('bookorbitpp.offline.button.downloaded') : t('bookorbitpp.offline.button.download')
})
const unavailableReason = computed(() => (support === 'ok' ? null : t(`bookorbitpp.offline.toast.${support}`)))
const removalDescription = computed(() => t('bookorbitpp.offline.confirmRemove.description', { title: props.book.title ?? '' }))

function entryAction(entry: Entry): string {
  const status = entry.record?.status
  if (status === 'queued' || status === 'downloading') return t('bookorbitpp.offline.actions.cancel')
  if (status === 'complete') return t('bookorbitpp.offline.actions.remove')
  return t('bookorbitpp.offline.button.downloadFormat', { format: entry.label })
}

function entryDetail(entry: Entry): string {
  const record = entry.record
  if (record?.status === 'downloading') return `${downloadPercent(record, progress.value[record.id])}%`
  if (record?.status === 'complete') return t('bookorbitpp.offline.status.complete')
  if (record?.status === 'failed' && record.failure) return t(`bookorbitpp.offline.failure.${record.failure}`)
  return entry.sizeBytes > 0 ? formatBytes(entry.sizeBytes) : ''
}

async function handleEntrySelect(entry: Entry) {
  const record = entry.record
  if (record?.status === 'queued' || record?.status === 'downloading') {
    await downloads.cancelDownload(record.id)
    return
  }
  if (record?.status === 'complete') {
    pendingRemoval.value = entry
    return
  }
  const result = await downloads.startDownload(props.book.id, entry.fileId)
  if (result === 'started') toast.success(t('bookorbitpp.offline.toast.started', { title: props.book.title ?? '' }))
  else toast.error(t(`bookorbitpp.offline.toast.${result}`))
}

function handleOpenDownloads() {
  void router.push({ name: 'offline-downloads' })
}

function handleRemoveCancel() {
  if (!removing.value) pendingRemoval.value = null
}

async function handleRemoveConfirm() {
  const record = pendingRemoval.value?.record
  if (!record) return
  removing.value = true
  try {
    await downloads.deleteDownload(record.id)
    toast.success(t('bookorbitpp.offline.toast.removed'))
  } finally {
    removing.value = false
    pendingRemoval.value = null
  }
}
</script>

<template>
  <template v-if="entries.length > 0">
    <Button v-if="unavailableReason" variant="outline" size="sm" disabled :title="unavailableReason">
      <Download aria-hidden="true" />
      <span>{{ t('bookorbitpp.offline.button.download') }}</span>
    </Button>
    <DropdownMenu v-else>
      <DropdownMenuTrigger as-child>
        <Button variant="outline" size="sm" :aria-label="t('bookorbitpp.offline.button.menuLabel')">
          <LoaderCircle v-if="inFlight" class="animate-spin" aria-hidden="true" />
          <CircleCheck v-else-if="anyComplete" class="text-primary" aria-hidden="true" />
          <Download v-else aria-hidden="true" />
          <span>{{ triggerLabel }}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="min-w-60">
        <DropdownMenuLabel>{{ t('bookorbitpp.offline.button.menuLabel') }}</DropdownMenuLabel>
        <DropdownMenuItem
          v-for="entry in entries"
          :key="entry.key"
          class="flex items-center justify-between gap-3"
          @select="handleEntrySelect(entry)"
        >
          <span>{{ entryAction(entry) }}</span>
          <span class="text-xs text-muted-foreground">{{ entryDetail(entry) }}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem @select="handleOpenDownloads">{{ t('bookorbitpp.offline.button.openDownloads') }}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <ConfirmDialog
      :open="pendingRemoval !== null"
      :title="t('bookorbitpp.offline.confirmRemove.title')"
      :description="removalDescription"
      :confirm-label="t('bookorbitpp.offline.confirmRemove.confirm')"
      :busy="removing"
      @confirm="handleRemoveConfirm"
      @cancel="handleRemoveCancel"
    />
  </template>
</template>
