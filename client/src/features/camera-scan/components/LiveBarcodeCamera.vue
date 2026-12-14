<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Camera, CameraOff } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useLiveBarcodeScanner } from '../composables/useLiveBarcodeScanner'

/** Starts on its own: opening the barcode screen is already the request to use the camera. */
const props = defineProps<{ autoStart?: boolean }>()
const emit = defineEmits<{ detected: [isbn: string] }>()

const { t } = useI18n()
const video = ref<HTMLVideoElement | null>(null)
const { state, start, stop } = useLiveBarcodeScanner(video, handleDetected)

function handleDetected(isbn: string): void {
  emit('detected', isbn)
}

function handleStart(): void {
  void start()
}

function handleStop(): void {
  stop()
}

onMounted(() => {
  if (props.autoStart) void start()
})

defineExpose({ start, stop })
</script>

<template>
  <div class="space-y-2">
    <div class="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-border bg-muted sm:aspect-video">
      <video ref="video" class="size-full object-cover" :class="state === 'scanning' ? '' : 'invisible'" muted playsinline aria-hidden="true" />
      <div v-if="state === 'scanning'" class="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden="true">
        <div class="h-1/3 w-3/4 rounded-xl border-2 border-primary shadow-[0_0_0_100vmax_var(--color-scrim)]" />
      </div>
      <div v-else class="absolute inset-0 grid place-items-center p-6 text-center">
        <div class="flex max-w-sm flex-col items-center gap-3">
          <CameraOff v-if="state === 'denied' || state === 'unavailable'" class="size-8 text-muted-foreground" aria-hidden="true" />
          <Camera v-else class="size-8 text-muted-foreground" aria-hidden="true" />
          <p v-if="state === 'denied'" class="text-sm text-muted-foreground">{{ t('bookorbitpp.cameraScan.barcode.denied') }}</p>
          <p v-else-if="state === 'unavailable'" class="text-sm text-muted-foreground">{{ t('bookorbitpp.cameraScan.barcode.unavailable') }}</p>
          <Button v-if="state !== 'unavailable'" type="button" size="sm" :disabled="state === 'starting'" @click="handleStart">
            {{ t('bookorbitpp.cameraScan.barcode.startCamera') }}
          </Button>
        </div>
      </div>
    </div>
    <div v-if="state === 'scanning'" class="flex items-center justify-between gap-3" role="status">
      <p class="text-sm text-muted-foreground">{{ t('bookorbitpp.cameraScan.barcode.aim') }}</p>
      <Button type="button" size="sm" variant="ghost" @click="handleStop">{{ t('bookorbitpp.cameraScan.barcode.stopCamera') }}</Button>
    </div>
  </div>
</template>
