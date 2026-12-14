<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import OfflineHomeSection from '../components/OfflineHomeSection.vue'
import OfflineLibrary from '../components/OfflineLibrary.vue'

/** Home while the app works without its server: what is being read, then every downloaded book. */
const { t } = useI18n()
</script>

<template>
  <div class="flex w-full flex-col gap-6 pt-2 pb-4" data-test="offline-home-view">
    <OfflineHomeSection />
    <section class="flex flex-col gap-3">
      <h2 class="text-base font-semibold text-foreground">{{ t('bookorbitpp.offline.library.title') }}</h2>
      <OfflineLibrary />
    </section>
  </div>
</template>
