<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { CloudOff, Download, RefreshCw, Search } from '@lucide/vue'
import PageTitleRow from '@/components/page-header/PageTitleRow.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import DownloadSection from '../components/DownloadSection.vue'
import DownloadStorageCard from '../components/DownloadStorageCard.vue'
import { groupOf, useOfflineDownloads, type DownloadGroup } from '../composables/useOfflineDownloads'
import { useOfflineMode } from '../composables/useOfflineMode'
import { useOfflineSync } from '../composables/useOfflineSync'
import { matchesDownloadQuery, readerRouteFor, sortDownloads, type DownloadSort } from '../lib/offline-display'
import { isInFlight, type OfflineDownloadRecord } from '../lib/offline-records'
import { OFFLINE_LAUNCH_PARAM } from '../lib/offline-urls'

type PendingAction = { type: 'remove'; record: OfflineDownloadRecord } | { type: 'removeGroup'; group: DownloadGroup } | { type: 'cancelAll' }

const SORTS: DownloadSort[] = ['progress', 'recent', 'size', 'title']

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { offline } = useOfflineMode()
const downloads = useOfflineDownloads()
const { records, progress, loaded, persisted, storage } = downloads
const { pendingCount, syncing, syncNow } = useOfflineSync()

const query = ref('')
const sort = ref<DownloadSort>('progress')
const pendingAction = ref<PendingAction | null>(null)
const busy = ref(false)

const matching = computed(() => records.value.filter((record) => matchesDownloadQuery(record, query.value)))
const incoming = computed(() => matching.value.filter((record) => isInFlight(record.status)))
const reading = computed(() =>
  sortDownloads(
    matching.value.filter((record) => !isInFlight(record.status) && groupOf(record.kind) === 'reading'),
    sort.value,
  ),
)
const listening = computed(() =>
  sortDownloads(
    matching.value.filter((record) => !isInFlight(record.status) && groupOf(record.kind) === 'listening'),
    sort.value,
  ),
)
const allIncoming = computed(() => records.value.filter((record) => isInFlight(record.status)))
const hasStored = (group: DownloadGroup) => records.value.some((record) => groupOf(record.kind) === group && !isInFlight(record.status))

const countLabel = computed(() => t('bookorbitpp.offline.count', { count: records.value.length }))
const pendingLabel = computed(() => t('bookorbitpp.offline.sync.pending', { count: pendingCount.value }))
const support = downloads.support()
const unsupportedLabel = support === 'ok' ? null : t(`bookorbitpp.offline.toast.${support}`)
const storageNote = computed(() => {
  if (downloads.native || persisted.value === null) return null
  return persisted.value ? t('bookorbitpp.offline.storage.persisted') : t('bookorbitpp.offline.storage.notPersisted')
})
const cancelAllLabel = computed(() => (allIncoming.value.length > 0 ? t('bookorbitpp.offline.actions.cancelAll') : null))
const removeReadingLabel = computed(() => (hasStored('reading') ? t('bookorbitpp.offline.actions.removeAll') : null))
const removeListeningLabel = computed(() => (hasStored('listening') ? t('bookorbitpp.offline.actions.removeAll') : null))
const sortOptions = computed(() => SORTS.map((value) => ({ value, label: t(`bookorbitpp.offline.sort.${value}`) })))
const noMatchLabel = computed(() => t('bookorbitpp.offline.search.noMatch', { query: query.value.trim() }))
const nothingMatches = computed(() => records.value.length > 0 && matching.value.length === 0)

const confirmCopy = computed(() => {
  const action = pendingAction.value
  if (!action) return { title: '', description: '', confirm: '' }
  if (action.type === 'remove') {
    return {
      title: t('bookorbitpp.offline.confirmRemove.title'),
      description: t('bookorbitpp.offline.confirmRemove.description', { title: action.record.title }),
      confirm: t('bookorbitpp.offline.confirmRemove.confirm'),
    }
  }
  if (action.type === 'cancelAll') {
    return {
      title: t('bookorbitpp.offline.confirmCancelAll.title'),
      description: t('bookorbitpp.offline.confirmCancelAll.description', { count: allIncoming.value.length }),
      confirm: t('bookorbitpp.offline.confirmCancelAll.confirm'),
    }
  }
  return {
    title: t(`bookorbitpp.offline.confirmRemoveGroup.${action.group}.title`),
    description: t(`bookorbitpp.offline.confirmRemoveGroup.${action.group}.description`),
    confirm: t('bookorbitpp.offline.confirmRemove.confirm'),
  }
})

onMounted(() => {
  void downloads.refreshEstimate()
  // The Android shell's offline page opens this page with a marker; it has done its job once here.
  if (OFFLINE_LAUNCH_PARAM in route.query) {
    const next = { ...route.query }
    delete next[OFFLINE_LAUNCH_PARAM]
    void router.replace({ query: next })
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
  pendingAction.value = { type: 'remove', record }
}

function handleBulk(section: string) {
  if (section === 'incoming') pendingAction.value = { type: 'cancelAll' }
  else if (section === 'reading' || section === 'listening') pendingAction.value = { type: 'removeGroup', group: section }
}

function handleConfirmCancel() {
  if (!busy.value) pendingAction.value = null
}

async function handleConfirm() {
  const action = pendingAction.value
  if (!action) return
  busy.value = true
  try {
    if (action.type === 'remove') {
      await downloads.deleteDownload(action.record.id)
      toast.success(t('bookorbitpp.offline.toast.removed'))
    } else if (action.type === 'cancelAll') {
      await downloads.cancelAllDownloads()
      toast.success(t('bookorbitpp.offline.toast.cancelledAll'))
    } else {
      await downloads.removeGroup(action.group)
      toast.success(t('bookorbitpp.offline.toast.removedGroup'))
    }
  } catch {
    toast.error(t('bookorbitpp.offline.toast.removeFailed'))
  } finally {
    busy.value = false
    pendingAction.value = null
  }
}

function handleSortChange(value: string | number) {
  const next = SORTS.find((option) => option === value)
  if (next) sort.value = next
}

async function handleSync() {
  await syncNow()
  if (pendingCount.value > 0 && !offline.value) toast.error(t('bookorbitpp.offline.toast.syncFailed'))
}
</script>

<template>
  <div class="flex w-full flex-col gap-4 pt-2 pb-4">
    <PageTitleRow class="shrink-0" :eyebrow="t('bookorbitpp.offline.eyebrow')" :title="t('bookorbitpp.offline.title')" :icon="Download">
      <template v-if="records.length > 0" #facts>
        <span>{{ countLabel }}</span>
      </template>
      <template v-if="pendingCount > 0" #actions>
        <Button size="sm" variant="outline" :disabled="syncing || offline" @click="handleSync">
          <RefreshCw :class="syncing ? 'animate-spin' : ''" aria-hidden="true" />
          <span>{{ syncing ? t('bookorbitpp.offline.sync.syncing') : t('bookorbitpp.offline.sync.now') }}</span>
        </Button>
      </template>
    </PageTitleRow>

    <p v-if="unsupportedLabel" class="rounded-lg border border-border bg-muted/50 p-3 text-sm text-foreground" role="status">
      {{ unsupportedLabel }}
    </p>

    <div v-if="offline" class="flex items-start gap-3 rounded-lg border border-border bg-muted/50 p-3 text-sm text-foreground" role="status">
      <CloudOff :size="18" class="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p>{{ t('bookorbitpp.offline.offlineNotice') }}</p>
    </div>

    <p v-if="pendingCount > 0" class="text-xs text-muted-foreground" role="status">{{ pendingLabel }}</p>

    <DownloadStorageCard v-if="records.length > 0" :storage="storage" :note="storageNote" />

    <div v-if="records.length > 0" class="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div class="relative min-w-0 flex-1">
        <Search :size="16" class="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          v-model="query"
          type="search"
          class="ps-9"
          :placeholder="t('bookorbitpp.offline.search.placeholder')"
          :aria-label="t('bookorbitpp.offline.search.label')"
          data-test="download-search"
        />
      </div>
      <label class="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
        <span>{{ t('bookorbitpp.offline.sort.label') }}</span>
        <Select :model-value="sort" class="w-auto" data-test="download-sort" @update:model-value="handleSortChange">
          <option v-for="option in sortOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </Select>
      </label>
    </div>

    <DownloadSection
      v-if="incoming.length > 0"
      section="incoming"
      :title="t('bookorbitpp.offline.sections.incoming')"
      :records="incoming"
      :progress="progress"
      :bulk-label="cancelAllLabel"
      @open="handleOpen"
      @cancel="handleCancel"
      @retry="handleRetry"
      @remove="handleRemove"
      @bulk="handleBulk"
    />
    <DownloadSection
      v-if="reading.length > 0"
      section="reading"
      :title="t('bookorbitpp.offline.sections.reading')"
      :records="reading"
      :progress="progress"
      :bulk-label="removeReadingLabel"
      bulk-destructive
      @open="handleOpen"
      @cancel="handleCancel"
      @retry="handleRetry"
      @remove="handleRemove"
      @bulk="handleBulk"
    />
    <DownloadSection
      v-if="listening.length > 0"
      section="listening"
      :title="t('bookorbitpp.offline.sections.listening')"
      :records="listening"
      :progress="progress"
      :bulk-label="removeListeningLabel"
      bulk-destructive
      @open="handleOpen"
      @cancel="handleCancel"
      @retry="handleRetry"
      @remove="handleRemove"
      @bulk="handleBulk"
    />

    <p v-if="nothingMatches" class="py-6 text-center text-sm text-muted-foreground" role="status">{{ noMatchLabel }}</p>

    <div
      v-else-if="records.length === 0 && loaded"
      class="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-12 text-center"
    >
      <Download :size="28" class="text-muted-foreground" aria-hidden="true" />
      <p class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.offline.emptyTitle') }}</p>
      <p class="max-w-sm text-sm text-muted-foreground">{{ t('bookorbitpp.offline.emptyBody') }}</p>
    </div>

    <ConfirmDialog
      :open="pendingAction !== null"
      :title="confirmCopy.title"
      :description="confirmCopy.description"
      :confirm-label="confirmCopy.confirm"
      :busy="busy"
      @confirm="handleConfirm"
      @cancel="handleConfirmCancel"
    />
  </div>
</template>
