<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { CloudOff, RotateCw } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useOfflineMode } from '../composables/useOfflineMode'
import { useOfflineSync } from '../composables/useOfflineSync'

/** A slim notice while the server cannot be reached; renders nothing otherwise. */
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { offline, retry } = useOfflineMode()
const { pendingCount } = useOfflineSync()
const retrying = ref(false)

const pendingLabel = computed(() => (pendingCount.value > 0 ? t('bookorbitpp.offline.sync.pending', { count: pendingCount.value }) : null))
const onDownloads = computed(() => route.name === 'offline-downloads')

async function handleRetry() {
  retrying.value = true
  try {
    await retry()
  } finally {
    retrying.value = false
  }
}

function handleOpenDownloads() {
  void router.push({ name: 'offline-downloads' })
}
</script>

<template>
  <div
    v-if="offline"
    class="flex items-center gap-2 border-b border-border bg-muted px-3 py-1.5 text-xs text-foreground sm:text-sm"
    role="status"
    data-test="offline-banner"
  >
    <CloudOff :size="16" class="shrink-0 text-muted-foreground" aria-hidden="true" />
    <p class="min-w-0 flex-1 leading-snug">
      <span>{{ t('bookorbitpp.offline.mode.banner') }}</span>
      <span v-if="pendingLabel" class="ms-1 text-muted-foreground">{{ pendingLabel }}</span>
    </p>
    <Button
      size="icon-sm"
      variant="ghost"
      :disabled="retrying"
      :aria-label="t('bookorbitpp.offline.mode.retry')"
      :title="t('bookorbitpp.offline.mode.retry')"
      @click="handleRetry"
    >
      <RotateCw :class="retrying ? 'animate-spin' : ''" aria-hidden="true" />
    </Button>
    <Button v-if="!onDownloads" size="sm" variant="outline" class="shrink-0" @click="handleOpenDownloads">
      {{ t('bookorbitpp.offline.mode.downloads') }}
    </Button>
  </div>
</template>
