<script setup lang="ts">
import { computed, useId } from 'vue'
import { SendHorizontal } from '@lucide/vue'
import { READING_HELP_MAX_TERM_LENGTH } from '@bookorbit/types'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const props = defineProps<{
  modelValue: string
  label: string
  placeholder: string
  hint: string
  submitLabel: string
  disabled: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  submit: [term: string]
}>()

const inputId = useId()
const hintId = useId()
const canSubmit = computed(() => !props.disabled && props.modelValue.trim().length > 0)

function handleInput(value: string | number) {
  emit('update:modelValue', String(value).slice(0, READING_HELP_MAX_TERM_LENGTH))
}

function handleSubmit() {
  if (canSubmit.value) emit('submit', props.modelValue.trim())
}
</script>

<template>
  <form class="flex flex-col gap-1.5" @submit.prevent="handleSubmit">
    <label :for="inputId" class="text-xs font-medium text-foreground">{{ label }}</label>
    <div class="flex gap-2">
      <Input
        :id="inputId"
        :model-value="modelValue"
        :placeholder="placeholder"
        :maxlength="READING_HELP_MAX_TERM_LENGTH"
        :aria-describedby="hintId"
        autocomplete="off"
        enterkeyhint="send"
        class="h-9 min-w-0 flex-1"
        @update:model-value="handleInput"
      />
      <Button type="submit" size="sm" class="h-9 shrink-0" :disabled="!canSubmit" :aria-label="submitLabel">
        <SendHorizontal />
        <span class="hidden sm:inline">{{ submitLabel }}</span>
      </Button>
    </div>
    <p :id="hintId" class="text-xs leading-relaxed text-muted-foreground">{{ hint }}</p>
  </form>
</template>
