<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { LoaderCircle, X } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { ANNOTATION_COLOR_NAME_MAX_ENTRIES, ANNOTATION_COLOR_NAME_MAX_LENGTH, ANNOTATION_HIGHLIGHT_COLORS } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { colorNameKey, useAnnotationColorNames } from '../composables/useAnnotationColorNames'

const props = defineProps<{
  open: boolean
  /** Colours the reader's highlights use beyond the palette, such as KOReader's exact shades. */
  extraColors?: string[]
}>()

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const colorNames = useAnnotationColorNames()
const draft = ref<Record<string, string>>({})

const rows = computed(() => {
  const palette = ANNOTATION_HIGHLIGHT_COLORS.map((color) => ({ key: color.hex.toUpperCase(), label: t(`annotations.colors.${color.name}`) }))
  const known = new Set(palette.map((row) => row.key))
  const extra: { key: string; label: string }[] = []
  for (const hex of [...(props.extraColors ?? []), ...Object.keys(colorNames.names.value)]) {
    const key = colorNameKey(hex)
    if (!key || known.has(key)) continue
    known.add(key)
    extra.push({ key, label: key })
  }
  return [...palette, ...extra]
})

const namedCount = computed(() => Object.values(draft.value).filter((value) => value.trim() !== '').length)
const overLimit = computed(() => namedCount.value > ANNOTATION_COLOR_NAME_MAX_ENTRIES)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    draft.value = { ...colorNames.names.value }
    void colorNames.load().then(() => {
      if (props.open) draft.value = { ...colorNames.names.value, ...draft.value }
    })
  },
  { immediate: true },
)

function handleInput(key: string, event: Event) {
  draft.value = { ...draft.value, [key]: (event.target as HTMLInputElement).value }
}

function handleOpenChange(open: boolean) {
  if (!open && !colorNames.isSaving.value) emit('close')
}

async function handleSave() {
  if (overLimit.value) return
  const ok = await colorNames.save(draft.value)
  if (ok) {
    toast.success(t('bookorbitpp.notebook.colorNames.saved'))
    emit('close')
  } else {
    toast.error(t('bookorbitpp.notebook.colorNames.saveFailed'))
  }
}
</script>

<template>
  <DialogRoot :open="open" @update:open="handleOpenChange">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[70] bg-scrim" />
      <DialogContent
        aria-modal="true"
        class="fixed left-1/2 top-1/2 z-[70] flex max-h-[min(40rem,calc(100svh-2rem))] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-border bg-card shadow-xl focus-visible:outline-none"
      >
        <header class="flex items-start gap-3 border-b border-border px-5 pb-3 pt-5">
          <div class="min-w-0 flex-1">
            <DialogTitle class="text-base font-semibold text-foreground">{{ t('bookorbitpp.notebook.colorNames.title') }}</DialogTitle>
            <DialogDescription class="mt-1 text-xs leading-relaxed text-muted-foreground">
              {{ t('bookorbitpp.notebook.colorNames.description') }}
            </DialogDescription>
          </div>
          <DialogClose
            class="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            :aria-label="t('common.close')"
          >
            <X :size="14" />
          </DialogClose>
        </header>

        <ul class="min-h-0 flex-1 overflow-y-auto px-5 py-3" data-testid="color-name-rows">
          <li v-for="row in rows" :key="row.key" class="grid grid-cols-[18px_6.5rem_minmax(0,1fr)] items-center gap-3 py-1.5">
            <span class="size-[18px] rounded-full border border-border" :style="{ backgroundColor: row.key }" aria-hidden="true" />
            <label :for="`color-name-${row.key}`" class="truncate text-xs text-muted-foreground">{{ row.label }}</label>
            <input
              :id="`color-name-${row.key}`"
              :value="draft[row.key] ?? ''"
              type="text"
              :maxlength="ANNOTATION_COLOR_NAME_MAX_LENGTH"
              :placeholder="t('bookorbitpp.notebook.colorNames.placeholder')"
              class="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
              @input="handleInput(row.key, $event)"
            />
          </li>
        </ul>

        <footer class="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
          <p v-if="overLimit" class="text-xs text-destructive">
            {{ t('bookorbitpp.notebook.colorNames.limit', { max: ANNOTATION_COLOR_NAME_MAX_ENTRIES }) }}
          </p>
          <div class="ml-auto flex gap-2">
            <DialogClose as-child>
              <Button variant="outline" :disabled="colorNames.isSaving.value">{{ t('common.cancel') }}</Button>
            </DialogClose>
            <Button :disabled="colorNames.isSaving.value || overLimit" @click="handleSave">
              <LoaderCircle v-if="colorNames.isSaving.value" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
              {{ t('bookorbitpp.notebook.colorNames.save') }}
            </Button>
          </div>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
