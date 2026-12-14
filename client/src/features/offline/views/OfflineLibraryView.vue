<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Library } from '@lucide/vue'
import PageTitleRow from '@/components/page-header/PageTitleRow.vue'
import OfflineLibrary from '../components/OfflineLibrary.vue'

const { t } = useI18n()
</script>

<template>
  <div class="flex w-full flex-col gap-4 pt-2 pb-4">
    <PageTitleRow class="shrink-0" :eyebrow="t('bookorbitpp.offline.eyebrow')" :title="t('bookorbitpp.offline.library.title')" :icon="Library" />
    <OfflineLibrary />
  </div>
</template>
