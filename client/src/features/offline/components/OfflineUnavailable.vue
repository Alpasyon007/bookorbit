<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { CloudOff, Download, RotateCw } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useOfflineMode } from '../composables/useOfflineMode'

/** Shown in place of a page that needs the server while the app works without it. */
const { t } = useI18n()
const router = useRouter()
const { retry } = useOfflineMode()
const retrying = ref(false)

function handleOpenDownloads() {
  void router.push({ name: 'offline-downloads' })
}

async function handleRetry() {
  retrying.value = true
  try {
    await retry()
  } finally {
    retrying.value = false
  }
}
</script>

<template>
  <div class="flex w-full flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center" role="status" data-test="offline-unavailable">
    <div class="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
      <CloudOff :size="22" aria-hidden="true" />
    </div>
    <h2 class="text-base font-semibold text-foreground">{{ t('bookorbitpp.offline.mode.unavailableTitle') }}</h2>
    <p class="max-w-sm text-sm text-muted-foreground">{{ t('bookorbitpp.offline.mode.unavailableBody') }}</p>
    <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
      <Button @click="handleOpenDownloads">
        <Download aria-hidden="true" />
        <span>{{ t('bookorbitpp.offline.mode.openDownloads') }}</span>
      </Button>
      <Button variant="outline" :disabled="retrying" @click="handleRetry">
        <RotateCw :class="retrying ? 'animate-spin' : ''" aria-hidden="true" />
        <span>{{ t('bookorbitpp.offline.mode.retry') }}</span>
      </Button>
    </div>
  </div>
</template>
