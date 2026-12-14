<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useOnline } from '@vueuse/core'
import { toast } from 'vue-sonner'
import { CloudOff, Download, HardDrive, RefreshCw } from '@lucide/vue'
import PageTitleRow from '@/components/page-header/PageTitleRow.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/formatting'
import DownloadRow from '../components/DownloadRow.vue'
import { useOfflineDownloads } from '../composables/useOfflineDownloads'
import { useOfflineSync } from '../composables/useOfflineSync'
import { readerRouteFor } from '../lib/offline-display'
import type { OfflineDownloadRecord } from '../lib/offline-records'
import { OFFLINE_LAUNCH_PARAM } from '../lib/offline-urls'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const online = useOnline()
const downloads = useOfflineDownloads()
const { records, progress, loaded, estimate, persisted, storageUsed } = downloads
const { pendingCount, syncing, syncNow } = useOfflineSync()

const pendingRemoval = ref<OfflineDownloadRecord | null>(null)
const removing = ref(false)

const countLabel = computed(() => t('bookorbitpp.offline.count', { count: records.value.length }))
const usedLabel = computed(() => t('bookorbitpp.offline.storage.used', { size: formatBytes(storageUsed.value) }))
const deviceLabel = computed(() =>
  estimate.value
    ? t('bookorbitpp.offline.storage.device', { used: formatBytes(estimate.value.usage), quota: formatBytes(estimate.value.quota) })
    : null,
)
const persistedLabel = computed(() => {
  if (persisted.value === null) return null
  return persisted.value ? t('bookorbitpp.offline.storage.persisted') : t('bookorbitpp.offline.storage.notPersisted')
})
const pendingLabel = computed(() => t('bookorbitpp.offline.sync.pending', { count: pendingCount.value }))
const support = downloads.support()
const unsupportedLabel = support === 'ok' ? null : t(`bookorbitpp.offline.toast.${support}`)
const removalDescription = computed(() => t('bookorbitpp.offline.confirmRemove.description', { title: pendingRemoval.value?.title ?? '' }))

onMounted(() => {
  void downloads.refreshEstimate()
  // The Android shell's offline page opens this page with a marker; it has done its job once here.
  if (OFFLINE_LAUNCH_PARAM in route.query) {
    const query = { ...route.query }
    delete query[OFFLINE_LAUNCH_PARAM]
    void router.replace({ query })
  }
})

function handleOpen(record: OfflineDownloadRecord) {
  void router.push(readerRouteFor(record))
}

function handleCancel(record: OfflineDownloadRecord) {
  void downloads.cancelDownload(record.id)
}

async function handleRetry(record: OfflineDownloadRecord) {
  const result = await downloads.retryDownload(record)
  if (result !== 'started') toast.error(t(`bookorbitpp.offline.toast.${result}`))
}

function handleRemove(record: OfflineDownloadRecord) {
  pendingRemoval.value = record
}

function handleRemoveCancel() {
  if (!removing.value) pendingRemoval.value = null
}

async function handleRemoveConfirm() {
  const record = pendingRemoval.value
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

async function handleSync() {
  await syncNow()
  if (pendingCount.value > 0 && online.value) toast.error(t('bookorbitpp.offline.toast.syncFailed'))
}
</script>

<template>
  <div class="flex w-full flex-col gap-4 pt-2 pb-4">
    <PageTitleRow class="shrink-0" :eyebrow="t('bookorbitpp.offline.eyebrow')" :title="t('bookorbitpp.offline.title')" :icon="Download">
      <template v-if="records.length > 0" #facts>
        <span>{{ countLabel }}</span>
      </template>
      <template v-if="pendingCount > 0" #actions>
        <Button size="sm" variant="outline" :disabled="syncing || !online" @click="handleSync">
          <RefreshCw :class="syncing ? 'animate-spin' : ''" aria-hidden="true" />
          <span>{{ syncing ? t('bookorbitpp.offline.sync.syncing') : t('bookorbitpp.offline.sync.now') }}</span>
        </Button>
      </template>
    </PageTitleRow>

    <p v-if="unsupportedLabel" class="rounded-lg border border-border bg-muted/50 p-3 text-sm text-foreground" role="status">
      {{ unsupportedLabel }}
    </p>

    <div v-if="!online" class="flex items-start gap-3 rounded-lg border border-border bg-muted/50 p-3 text-sm text-foreground" role="status">
      <CloudOff :size="18" class="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p>{{ t('bookorbitpp.offline.offlineNotice') }}</p>
    </div>

    <p v-if="pendingCount > 0" class="text-xs text-muted-foreground" role="status">{{ pendingLabel }}</p>

    <section v-if="records.length > 0" class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span class="inline-flex items-center gap-1.5">
        <HardDrive :size="14" aria-hidden="true" />
        {{ usedLabel }}
      </span>
      <span v-if="deviceLabel">{{ deviceLabel }}</span>
      <span v-if="persistedLabel">{{ persistedLabel }}</span>
    </section>

    <ul v-if="records.length > 0" class="flex flex-col gap-2">
      <DownloadRow
        v-for="record in records"
        :key="record.id"
        :record="record"
        :progress="progress[record.id] ?? null"
        @open="handleOpen"
        @cancel="handleCancel"
        @retry="handleRetry"
        @remove="handleRemove"
      />
    </ul>

    <div v-else-if="loaded" class="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-12 text-center">
      <Download :size="28" class="text-muted-foreground" aria-hidden="true" />
      <p class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.offline.emptyTitle') }}</p>
      <p class="max-w-sm text-sm text-muted-foreground">{{ t('bookorbitpp.offline.emptyBody') }}</p>
    </div>

    <ConfirmDialog
      :open="pendingRemoval !== null"
      :title="t('bookorbitpp.offline.confirmRemove.title')"
      :description="removalDescription"
      :confirm-label="t('bookorbitpp.offline.confirmRemove.confirm')"
      :busy="removing"
      @confirm="handleRemoveConfirm"
      @cancel="handleRemoveCancel"
    />
  </div>
</template>
