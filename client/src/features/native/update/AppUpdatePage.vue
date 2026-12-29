<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { CircleAlert, Download, RefreshCw, Smartphone, X } from '@lucide/vue'
import PageTitleRow from '@/components/page-header/PageTitleRow.vue'
import { Button } from '@/components/ui/button'
import { formatPercent } from '@/i18n/formatters'
import { formatBytes } from '@/lib/formatting'
import { useAppUpdate } from './useAppUpdate'

const { t } = useI18n()
const { installed, release, phase, bytesDone, failure, checkFailed, status, available, ready, check, download, cancel, install } = useAppUpdate()

let onPage = true

const checking = computed(() => phase.value === 'checking')
const downloading = computed(() => phase.value === 'downloading')
const installing = computed(() => phase.value === 'installing')

const statusLabel = computed(() => {
  if (downloading.value) return t('bookorbitpp.appUpdate.downloading')
  if (checking.value) return t('bookorbitpp.appUpdate.checking')
  if (ready.value) return t('bookorbitpp.appUpdate.status.ready')
  return status.value ? t(`bookorbitpp.appUpdate.status.${status.value}`) : null
})
const share = computed(() => (release.value ? Math.min(1, bytesDone.value / release.value.size) : 0))
const progressLabel = computed(() =>
  t('bookorbitpp.appUpdate.progress', {
    done: formatBytes(bytesDone.value),
    total: formatBytes(release.value?.size),
    percent: formatPercent(share.value),
  }),
)
const updateLabel = computed(() => t('bookorbitpp.appUpdate.update', { size: formatBytes(release.value?.size) }))
const failureLabel = computed(() => {
  if (failure.value) return t(`bookorbitpp.appUpdate.failures.${failure.value}`)
  return checkFailed.value ? t('bookorbitpp.appUpdate.checkFailed') : null
})
/** Choosing to stop is not an error. */
const failureTone = computed(() => (failure.value === 'CANCELLED' ? 'text-muted-foreground' : 'text-destructive'))
const showPermissionHint = computed(() => available.value && installed.value?.canInstall === false)

onMounted(() => void check())
onBeforeUnmount(() => {
  onPage = false
})

/** Android's confirmation opens by itself only for someone still waiting here; otherwise Install stays on this page. */
async function handleUpdate() {
  if ((await download()) && onPage && document.visibilityState === 'visible') await install()
}

function handleInstall() {
  void install()
}

function handleCancel() {
  void cancel()
}

function handleCheck() {
  void check()
}
</script>

<template>
  <div class="app-chrome mx-auto flex w-full max-w-2xl flex-col gap-5 pb-6" data-testid="app-update-page">
    <PageTitleRow :title="t('bookorbitpp.appUpdate.title')" :icon="Smartphone" />

    <section class="flex flex-col gap-4 rounded-(--shell-radius) border border-(--shell-border) bg-(--shell-surface) p-4">
      <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-[14.5px]">
        <dt class="text-muted-foreground">{{ t('bookorbitpp.appUpdate.installed') }}</dt>
        <dd class="truncate text-end font-medium" data-testid="app-update-installed">{{ installed?.versionName ?? '-' }}</dd>
        <template v-if="release">
          <dt class="text-muted-foreground">{{ t('bookorbitpp.appUpdate.offered') }}</dt>
          <dd class="truncate text-end font-medium" data-testid="app-update-offered">{{ release.versionName }}</dd>
        </template>
      </dl>

      <p v-if="statusLabel" class="text-[14.5px]" role="status" data-testid="app-update-status">{{ statusLabel }}</p>

      <div v-if="downloading" class="flex flex-col gap-2" data-testid="app-update-progress">
        <div
          class="h-2 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          :aria-label="t('bookorbitpp.appUpdate.downloading')"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="Math.round(share * 100)"
        >
          <div class="h-full bg-primary" :style="{ width: `${share * 100}%` }" />
        </div>
        <p class="text-[13px] text-muted-foreground tabular-nums">{{ progressLabel }}</p>
      </div>

      <p v-if="failureLabel" class="flex items-start gap-2 text-[13.5px]" :class="failureTone" role="alert" data-testid="app-update-failure">
        <CircleAlert :size="17" class="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{{ failureLabel }}</span>
      </p>

      <Button v-if="downloading" variant="outline" size="lg" data-testid="app-update-cancel" @click="handleCancel">
        <X aria-hidden="true" />
        {{ t('common.cancel') }}
      </Button>
      <Button v-else-if="ready" size="lg" :disabled="installing" data-testid="app-update-install" @click="handleInstall">
        <Smartphone aria-hidden="true" />
        {{ installing ? t('bookorbitpp.appUpdate.installing') : t('bookorbitpp.appUpdate.install') }}
      </Button>
      <Button v-else-if="available" size="lg" :disabled="checking" data-testid="app-update-start" @click="handleUpdate">
        <Download aria-hidden="true" />
        {{ updateLabel }}
      </Button>
      <Button v-else variant="outline" size="lg" :disabled="checking" data-testid="app-update-check" @click="handleCheck">
        <RefreshCw :class="checking ? 'animate-spin' : ''" aria-hidden="true" />
        {{ t('bookorbitpp.appUpdate.check') }}
      </Button>

      <div v-if="available" class="flex flex-col gap-1.5 text-[13px] text-muted-foreground">
        <p>{{ t('bookorbitpp.appUpdate.kept') }}</p>
        <p v-if="showPermissionHint" data-testid="app-update-permission">{{ t('bookorbitpp.appUpdate.permission') }}</p>
      </div>
    </section>
  </div>
</template>
