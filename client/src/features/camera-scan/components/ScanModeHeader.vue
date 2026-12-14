<script setup lang="ts">
import type { Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronLeft } from '@lucide/vue'
import PageTitleRow from '@/components/page-header/PageTitleRow.vue'

defineProps<{ title: string; icon: Component; intro: string }>()

const { t } = useI18n()
</script>

<template>
  <header class="mb-5 space-y-2">
    <PageTitleRow :title="title" :icon="icon">
      <template #eyebrow>
        <RouterLink
          :to="{ name: 'camera-scan' }"
          class="inline-flex w-fit items-center gap-0.5 text-[10.5px] leading-[13px] font-bold tracking-[0.08em] text-muted-foreground uppercase hover:text-foreground"
        >
          <ChevronLeft :size="12" aria-hidden="true" />
          {{ t('bookorbitpp.cameraScan.back') }}
        </RouterLink>
      </template>
    </PageTitleRow>
    <p class="max-w-2xl text-sm text-muted-foreground">{{ intro }}</p>
  </header>
</template>
