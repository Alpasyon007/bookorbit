<script setup lang="ts">
import { Loader2 } from '@lucide/vue'
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { Button } from '@/components/ui/button'

/** The form dialog the panel's edits and fixes share, above the reader's sheet. */
const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    description: string
    submitLabel: string
    cancelLabel: string
    busy?: boolean
    submitDisabled?: boolean
    error?: string | null
    destructive?: boolean
  }>(),
  { busy: false, submitDisabled: false, error: null, destructive: false },
)

const emit = defineEmits<{
  'update:open': [open: boolean]
  submit: []
}>()

function handleOpenChange(open: boolean) {
  if (!open && props.busy) return
  emit('update:open', open)
}

function handleCancel() {
  if (!props.busy) emit('update:open', false)
}

function handleSubmit() {
  if (!props.busy && !props.submitDisabled) emit('submit')
}
</script>

<template>
  <DialogRoot :open="props.open" @update:open="handleOpenChange">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[70] bg-scrim" />
      <DialogContent
        class="fixed left-1/2 top-1/2 z-[70] flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-border bg-card shadow-xl focus-visible:outline-none"
      >
        <form class="flex min-h-0 flex-1 flex-col" @submit.prevent="handleSubmit">
          <div class="shrink-0 px-5 pt-5">
            <DialogTitle class="text-base font-semibold text-foreground">{{ props.title }}</DialogTitle>
            <DialogDescription class="mt-1 text-sm text-muted-foreground">{{ props.description }}</DialogDescription>
          </div>
          <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <slot />
          </div>
          <p v-if="props.error" role="alert" class="shrink-0 px-5 pb-2 text-sm text-destructive">{{ props.error }}</p>
          <div class="flex shrink-0 justify-end gap-2 border-t border-border px-5 py-3">
            <Button type="button" variant="outline" :disabled="props.busy" @click="handleCancel">{{ props.cancelLabel }}</Button>
            <Button type="submit" :variant="props.destructive ? 'destructive' : 'default'" :disabled="props.busy || props.submitDisabled">
              <Loader2 v-if="props.busy" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
              {{ props.submitLabel }}
            </Button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
