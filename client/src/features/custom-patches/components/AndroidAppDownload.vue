<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Download } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/formatting'
import { useAndroidAppDownload } from '../composables/useAndroidAppDownload'

const { t } = useI18n()
const { release, loaded, busy, failed, check, download } = useAndroidAppDownload()

const details = computed(() => {
  if (release.value) {
    return t('settings.customPatches.androidApp.details', { version: release.value.versionName, size: formatBytes(release.value.size) })
  }
  if (loaded.value) return t('settings.customPatches.androidApp.notOffered')
  return failed.value ? null : t('common.loading')
})

onMounted(() => void check())

function handleDownload() {
  void download()
}

function handleRetry() {
  void check()
}
</script>

<template>
  <section aria-labelledby="custom-patches-android-app-title">
    <h3 id="custom-patches-android-app-title" class="settings-group-label">{{ t('settings.customPatches.androidApp.title') }}</h3>
    <div class="settings-card">
      <div class="settings-row flex-wrap">
        <div class="min-w-0">
          <p class="settings-label">{{ t('settings.customPatches.androidApp.name') }}</p>
          <p v-if="details" class="settings-hint" role="status">{{ details }}</p>
          <p v-if="release" class="settings-hint">{{ t('settings.customPatches.androidApp.installHint') }}</p>
          <p v-if="failed" class="settings-hint text-destructive" role="alert">{{ t('settings.customPatches.androidApp.failed') }}</p>
        </div>
        <Button v-if="release" type="button" size="sm" :disabled="busy" @click="handleDownload">
          <Download class="size-4" aria-hidden="true" />
          {{ t('settings.customPatches.androidApp.download') }}
        </Button>
        <Button v-else-if="failed" type="button" variant="outline" size="sm" @click="handleRetry">{{ t('common.retry') }}</Button>
      </div>
    </div>
  </section>
</template>
