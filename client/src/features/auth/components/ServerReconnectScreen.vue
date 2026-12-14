<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ServerOff } from '@lucide/vue'
import { useSessionBootstrap } from '../composables/useSessionBootstrap'
import AuthAlert from './AuthAlert.vue'
import AuthPlate from './AuthPlate.vue'
import AuthSubmit from './AuthSubmit.vue'
import OfflineDownloadsLink from '@/features/offline/components/OfflineDownloadsLink.vue'
import NativeServerSwitch from '@/features/native/NativeServerSwitch.vue'

const { t } = useI18n()
const { retryNow } = useSessionBootstrap()

const retrying = ref(false)
// BookOrbit++: in the Android app a server that moved can be given its new address from here.
const serverStepOpen = ref(false)
const heading = computed(() => (serverStepOpen.value ? t('bookorbitpp.nativeApp.server.heading') : t('auth.reconnect.heading')))

async function handleRetry() {
  retrying.value = true
  try {
    await retryNow()
  } finally {
    retrying.value = false
  }
}
</script>

<template>
  <AuthPlate :heading="heading">
    <NativeServerSwitch v-model:open="serverStepOpen" />
    <form v-if="!serverStepOpen" class="flex flex-col gap-4" @submit.prevent="handleRetry">
      <AuthAlert tone="notice" :icon="ServerOff">{{ t('auth.reconnect.description') }}</AuthAlert>
      <AuthSubmit :label="t('auth.reconnect.retry')" :loading-label="t('auth.reconnect.retrying')" :loading="retrying" />
    </form>
    <OfflineDownloadsLink />
  </AuthPlate>
</template>
