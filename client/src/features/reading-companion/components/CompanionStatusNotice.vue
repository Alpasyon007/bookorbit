<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Loader2, PowerOff, RefreshCw, Settings } from '@lucide/vue'

defineProps<{
  loading: boolean
  failed: boolean
  supported: boolean
  canManageAi: boolean
}>()

const emit = defineEmits<{ retry: [] }>()

const { t } = useI18n()

function handleRetry() {
  emit('retry')
}
</script>

<template>
  <div class="flex flex-col items-center gap-3 px-4 py-8 text-center">
    <template v-if="loading">
      <Loader2 :size="20" class="animate-spin text-muted-foreground" />
      <p class="text-sm text-muted-foreground">{{ t('bookorbitpp.readingCompanion.status.loading') }}</p>
    </template>

    <template v-else-if="failed">
      <p class="text-sm text-muted-foreground">{{ t('bookorbitpp.readingCompanion.status.loadFailed') }}</p>
      <button
        type="button"
        class="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
        @click="handleRetry"
      >
        <RefreshCw :size="12" />
        {{ t('bookorbitpp.readingCompanion.status.retry') }}
      </button>
    </template>

    <p v-else-if="!supported" class="text-sm text-muted-foreground">{{ t('bookorbitpp.readingCompanion.status.unsupported') }}</p>

    <template v-else>
      <span class="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <PowerOff :size="18" />
      </span>
      <p class="text-sm font-medium text-foreground">{{ t('bookorbitpp.readingCompanion.status.offTitle') }}</p>
      <p class="max-w-xs text-xs leading-relaxed text-muted-foreground">
        {{ canManageAi ? t('bookorbitpp.readingCompanion.status.offAdmin') : t('bookorbitpp.readingCompanion.status.offReader') }}
      </p>
      <RouterLink
        v-if="canManageAi"
        :to="{ name: 'settings-admin-ai' }"
        class="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
      >
        <Settings :size="13" />
        {{ t('bookorbitpp.readingCompanion.status.openSettings') }}
      </RouterLink>
    </template>
  </div>
</template>
