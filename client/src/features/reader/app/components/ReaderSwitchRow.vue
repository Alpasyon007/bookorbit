<script setup lang="ts">
import { useId } from 'vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'

defineProps<{ label: string; hint?: string; modelValue: boolean }>()

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

const labelId = useId()
const hintId = useId()

function setValue(value: boolean) {
  emit('update:modelValue', value)
}
</script>

<template>
  <div class="flex min-h-12 items-center justify-between gap-4 py-1.5">
    <div class="min-w-0">
      <p :id="labelId" class="text-sm text-foreground">{{ label }}</p>
      <p v-if="hint" :id="hintId" class="mt-0.5 text-xs text-muted-foreground">{{ hint }}</p>
    </div>
    <ToggleSwitch :model-value="modelValue" :aria-labelledby="labelId" :aria-describedby="hint ? hintId : undefined" @update:model-value="setValue" />
  </div>
</template>
