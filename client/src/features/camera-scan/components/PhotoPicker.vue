<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Camera, ImageUp } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { isNativeApp } from '@/features/native/platform'

defineProps<{ disabled?: boolean; takeLabel?: string }>()
const emit = defineEmits<{ picked: [file: File] }>()

const { t } = useI18n()
const cameraInput = ref<HTMLInputElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
// Both buttons are always offered. A phone leads with the camera; a desktop, where `capture` is
// ignored and both open the file picker, leads with choosing a file.
const cameraFirst = isNativeApp() || window.matchMedia?.('(pointer: coarse)').matches === true

function handleTake(): void {
  cameraInput.value?.click()
}

function handleChoose(): void {
  fileInput.value?.click()
}

function handleChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // Cleared so picking the same photo again still fires a change.
  input.value = ''
  if (file) emit('picked', file)
}
</script>

<template>
  <div class="flex flex-wrap gap-2" :class="cameraFirst ? '' : 'flex-row-reverse justify-end'">
    <Button type="button" :variant="cameraFirst ? 'default' : 'outline'" :disabled="disabled" class="max-sm:flex-1" @click="handleTake">
      <Camera aria-hidden="true" />
      {{ takeLabel ?? t('bookorbitpp.cameraScan.photo.take') }}
    </Button>
    <Button type="button" :variant="cameraFirst ? 'outline' : 'default'" :disabled="disabled" class="max-sm:flex-1" @click="handleChoose">
      <ImageUp aria-hidden="true" />
      {{ t('bookorbitpp.cameraScan.photo.choose') }}
    </Button>
    <input ref="cameraInput" type="file" accept="image/*" capture="environment" class="hidden" tabindex="-1" @change="handleChange" />
    <input ref="fileInput" type="file" accept="image/*" class="hidden" tabindex="-1" @change="handleChange" />
  </div>
</template>
