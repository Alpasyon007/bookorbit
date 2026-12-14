<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Download } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useOfflineDownloads } from '../composables/useOfflineDownloads'

/** Offers the Downloads page while the server cannot be reached, when this device holds any. */
const { t } = useI18n()
const router = useRouter()
const { records } = useOfflineDownloads()

const hasDownloads = computed(() => records.value.some((record) => record.status === 'complete'))

function handleOpen() {
  void router.push({ name: 'offline-downloads' })
}
</script>

<template>
  <div v-if="hasDownloads" class="flex flex-col items-center gap-2 text-center">
    <Button variant="outline" class="w-full" @click="handleOpen">
      <Download aria-hidden="true" />
      <span>{{ t('bookorbitpp.offline.reconnect.openDownloads') }}</span>
    </Button>
    <p class="text-xs text-muted-foreground">{{ t('bookorbitpp.offline.reconnect.hint') }}</p>
  </div>
</template>
