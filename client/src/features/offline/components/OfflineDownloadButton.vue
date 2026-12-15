<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { CircleAlert, CircleCheck, CloudDownload, CloudOff, LoaderCircle, Pause } from '@lucide/vue'
import { READER_OPENABLE_FORMATS, type BookDetail } from '@bookorbit/types'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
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
import { useOfflineMode } from '../composables/useOfflineMode'
import { useOfflineSync } from '../composables/useOfflineSync'
import { offlineKindOf } from '../lib/offline-download'
import { downloadPercent } from '../lib/offline-display'
import { isInFlight, type OfflineDownloadRecord } from '../lib/offline-records'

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
const { offline } = useOfflineMode()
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

const inFlight = computed(() => entries.value.find((entry) => isInFlight(entry.record?.status))?.record ?? null)
const anyComplete = computed(() => entries.value.some((entry) => entry.record?.status === 'complete'))
const anyFailed = computed(() => entries.value.some((entry) => entry.record?.status === 'failed'))
/** One format and nothing stored yet: a tap downloads straight away. */
const directEntry = computed(() => (entries.value.length === 1 && !entries.value[0]!.record ? entries.value[0]! : null))
const inFlightPercent = computed(() => (inFlight.value ? downloadPercent(inFlight.value, progress.value[inFlight.value.id]) : 0))

// Icon only, sized to sit in the book page's row of action buttons; the label is its name and tooltip.
const BUTTON_CLASS =
  'relative flex h-9 w-full items-center justify-center overflow-hidden rounded-md border border-input bg-background text-sm transition-colors hover:bg-muted disabled:opacity-50'

const triggerLabel = computed(() => {
  const running = inFlight.value
  if (running) {
    if (running.status === 'downloading') return t('bookorbitpp.offline.button.downloading', { percent: inFlightPercent.value })
    return t(`bookorbitpp.offline.status.${running.status}`)
  }
  if (anyComplete.value) return t('bookorbitpp.offline.button.downloaded')
  if (anyFailed.value) return t('bookorbitpp.offline.status.failed')
  return t('bookorbitpp.offline.button.download')
})
const unavailableReason = computed(() => {
  if (support !== 'ok') return t(`bookorbitpp.offline.toast.${support}`)
  if (offline.value && !entries.value.some((entry) => entry.record)) return t('bookorbitpp.offline.mode.needsServer')
  return null
})
const removalDescription = computed(() => t('bookorbitpp.offline.confirmRemove.description', { title: props.book.title ?? '' }))

function entryAction(entry: Entry): string {
  const status = entry.record?.status
  if (isInFlight(status)) return t('bookorbitpp.offline.actions.cancel')
  if (status === 'complete') return t('bookorbitpp.offline.actions.remove')
  if (status === 'failed') return t('bookorbitpp.offline.button.retryFormat', { format: entry.label })
  return t('bookorbitpp.offline.button.downloadFormat', { format: entry.label })
}

function entryDetail(entry: Entry): string {
  const record = entry.record
  if (record?.status === 'downloading') return `${downloadPercent(record, progress.value[record.id])}%`
  if (record && isInFlight(record.status)) return t(`bookorbitpp.offline.status.${record.status}`)
  if (record?.status === 'complete') return t('bookorbitpp.offline.status.complete')
  if (record?.status === 'failed' && record.failure) return t(`bookorbitpp.offline.failure.${record.failure}`)
  return entry.sizeBytes > 0 ? formatBytes(entry.sizeBytes) : ''
}

/** Starting a download plans it with the server; cancelling and removing work offline too. */
function entryDisabled(entry: Entry): boolean {
  return offline.value && (!entry.record || entry.record.status === 'failed')
}

async function start(entry: Entry) {
  const result =
    entry.record?.status === 'failed' ? await downloads.retryDownload(entry.record) : await downloads.startDownload(props.book.id, entry.fileId)
  if (result === 'started') toast.success(t('bookorbitpp.offline.toast.started', { title: props.book.title ?? '' }))
  else toast.error(t(`bookorbitpp.offline.toast.${result}`))
}

async function handleEntrySelect(entry: Entry) {
  const record = entry.record
  if (record && isInFlight(record.status)) {
    await downloads.cancelDownload(record.id)
    return
  }
  if (record?.status === 'complete') {
    pendingRemoval.value = entry
    return
  }
  await start(entry)
}

async function handleDirectDownload() {
  if (directEntry.value) await start(directEntry.value)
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
    <button v-if="unavailableReason" :class="BUTTON_CLASS" disabled :title="unavailableReason" :aria-label="unavailableReason">
      <CloudOff v-if="offline" class="size-3.5" aria-hidden="true" />
      <CloudDownload v-else class="size-3.5" aria-hidden="true" />
    </button>
    <button
      v-else-if="directEntry"
      :class="BUTTON_CLASS"
      :title="t('bookorbitpp.offline.button.download')"
      :aria-label="t('bookorbitpp.offline.button.download')"
      data-test="offline-download-direct"
      @click="handleDirectDownload"
    >
      <CloudDownload class="size-3.5" aria-hidden="true" />
    </button>
    <DropdownMenu v-else>
      <DropdownMenuTrigger as-child>
        <button :class="BUTTON_CLASS" :title="triggerLabel" :aria-label="triggerLabel">
          <LoaderCircle v-if="inFlight?.status === 'downloading' || inFlight?.status === 'queued'" class="size-3.5 animate-spin" aria-hidden="true" />
          <Pause v-else-if="inFlight" class="size-3.5" aria-hidden="true" />
          <CircleCheck v-else-if="anyComplete" class="size-3.5 text-primary" aria-hidden="true" />
          <CircleAlert v-else-if="anyFailed" class="size-3.5 text-destructive" aria-hidden="true" />
          <CloudDownload v-else class="size-3.5" aria-hidden="true" />
          <span
            v-if="inFlight"
            class="absolute inset-x-0 bottom-0 h-0.5 bg-muted"
            role="progressbar"
            :aria-valuenow="inFlightPercent"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <span class="block h-full bg-primary transition-[width] duration-300" :style="{ width: `${inFlightPercent}%` }" />
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="min-w-60">
        <DropdownMenuLabel>{{ t('bookorbitpp.offline.button.menuLabel') }}</DropdownMenuLabel>
        <DropdownMenuItem
          v-for="entry in entries"
          :key="entry.key"
          class="flex items-center justify-between gap-3"
          :disabled="entryDisabled(entry)"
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
