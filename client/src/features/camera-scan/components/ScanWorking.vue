<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Loader2 } from '@lucide/vue'
import { Button } from '@/components/ui/button'

defineProps<{ message: string; cancellable?: boolean }>()
const emit = defineEmits<{ cancel: [] }>()

const { t } = useI18n()

function handleCancel(): void {
  emit('cancel')
}
</script>

<template>
  <div class="flex items-center gap-3 rounded-xl border border-border bg-card p-4" role="status" aria-live="polite">
    <Loader2 class="size-5 shrink-0 animate-spin text-primary" aria-hidden="true" />
    <p class="min-w-0 flex-1 text-sm text-foreground">{{ message }}</p>
    <Button v-if="cancellable" type="button" size="sm" variant="ghost" @click="handleCancel">{{ t('common.cancel') }}</Button>
  </div>
</template>
