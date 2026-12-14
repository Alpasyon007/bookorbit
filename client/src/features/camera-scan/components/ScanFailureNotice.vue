<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { CircleAlert } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import type { ScanFailure } from '../api/cameraScanApi'

const props = defineProps<{ failure: ScanFailure; retryable?: boolean }>()
const emit = defineEmits<{ retry: [] }>()

const { t } = useI18n()

const message = computed(() => {
  switch (props.failure) {
    case 'photoScansOff':
      return t('bookorbitpp.cameraScan.failures.photoScansOff')
    case 'budget':
      return t('bookorbitpp.cameraScan.failures.budget')
    case 'timeout':
      return t('bookorbitpp.cameraScan.failures.timeout')
    case 'refused':
      return t('bookorbitpp.cameraScan.failures.refused')
    case 'photoInvalid':
      return t('bookorbitpp.cameraScan.failures.photoInvalid')
    case 'provider':
      return t('bookorbitpp.cameraScan.failures.provider')
    case 'routesClosed':
      return t('bookorbitpp.cameraScan.failures.routesClosed')
    case 'throttled':
      return t('bookorbitpp.cameraScan.failures.throttled')
    case 'notEpub':
      return t('bookorbitpp.cameraScan.failures.notEpub')
    case 'fileUnavailable':
      return t('bookorbitpp.cameraScan.failures.fileUnavailable')
    case 'noBarcode':
      return t('bookorbitpp.cameraScan.failures.noBarcode')
    case 'network':
      return t('bookorbitpp.cameraScan.failures.network')
    default:
      return t('bookorbitpp.cameraScan.failures.unknown')
  }
})

function handleRetry(): void {
  emit('retry')
}
</script>

<template>
  <div class="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4" role="alert">
    <CircleAlert class="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
    <div class="min-w-0 flex-1 space-y-3">
      <p class="text-sm text-foreground">{{ message }}</p>
      <Button v-if="retryable" type="button" size="sm" variant="outline" @click="handleRetry">{{ t('common.retry') }}</Button>
    </div>
  </div>
</template>
