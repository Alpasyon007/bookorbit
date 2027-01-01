<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Minus, Plus } from '@lucide/vue'

const props = defineProps<{
  label: string
  /** The current value as the reader should read it. */
  value: string
  canDecrease: boolean
  canIncrease: boolean
}>()

const emit = defineEmits<{ decrease: []; increase: [] }>()

const { t } = useI18n()

function decrease() {
  emit('decrease')
}

function increase() {
  emit('increase')
}

const buttonClass =
  'flex size-10 items-center justify-center rounded-full text-foreground active:bg-background focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-30'
</script>

<template>
  <div class="flex min-h-12 items-center justify-between gap-3" role="group" :aria-label="props.label">
    <span class="text-sm text-foreground">{{ props.label }}</span>
    <div class="flex shrink-0 items-center rounded-full bg-muted">
      <button
        type="button"
        :class="buttonClass"
        :disabled="!props.canDecrease"
        :aria-label="t('bookorbitpp.readerChrome.settings.decrease', { name: props.label })"
        @click="decrease"
      >
        <Minus :size="16" aria-hidden="true" />
      </button>
      <span class="min-w-14 text-center text-[13px] font-semibold tabular-nums" aria-live="polite">{{ props.value }}</span>
      <button
        type="button"
        :class="buttonClass"
        :disabled="!props.canIncrease"
        :aria-label="t('bookorbitpp.readerChrome.settings.increase', { name: props.label })"
        @click="increase"
      >
        <Plus :size="16" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
