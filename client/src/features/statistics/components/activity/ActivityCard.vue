<script setup lang="ts">
import { useId, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { AlertCircle, Lock } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { ActivityStatus } from '../../composables/useActivityStatistics'
import ChartEmptyState from '../ChartEmptyState.vue'

defineProps<{
  title: string
  description?: string
  icon: Component
  status: ActivityStatus
  empty: boolean
  emptyTitle: string
  emptyDescription?: string
}>()

const emit = defineEmits<{ retry: [] }>()

const { t } = useI18n()
const headingId = useId()

function handleRetry(): void {
  emit('retry')
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-4 text-card-foreground shadow-sm sm:p-5" :aria-labelledby="headingId">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div class="flex min-w-0 items-start gap-2.5">
        <span class="shrink-0 rounded-md bg-primary/12 p-2 text-primary" aria-hidden="true">
          <component :is="icon" class="size-4" />
        </span>
        <div class="min-w-0">
          <h2 :id="headingId" class="text-sm font-semibold text-foreground">{{ title }}</h2>
          <p v-if="description" class="text-xs text-muted-foreground">{{ description }}</p>
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <slot name="controls" />
      </div>
    </header>

    <div v-if="status === 'loading' || status === 'idle'" role="status" :aria-label="t('bookorbitpp.activity.loading')">
      <Skeleton class="h-56 w-full rounded-lg" />
    </div>
    <div v-else-if="status === 'unavailable'" class="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
      <Lock class="size-6" aria-hidden="true" />
      <p class="text-sm">{{ t('bookorbitpp.activity.unavailable') }}</p>
    </div>
    <div v-else-if="status === 'error'" class="flex flex-col items-center gap-3 py-10 text-center text-muted-foreground" role="alert">
      <AlertCircle class="size-6" aria-hidden="true" />
      <p class="text-sm">{{ t('bookorbitpp.activity.error') }}</p>
      <Button variant="outline" size="sm" @click="handleRetry">{{ t('bookorbitpp.activity.retry') }}</Button>
    </div>
    <div v-else-if="empty" class="py-8">
      <ChartEmptyState :icon :title="emptyTitle" :description="emptyDescription" />
    </div>
    <slot v-else />
  </section>
</template>
