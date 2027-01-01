<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RotateCcw, X } from '@lucide/vue'

/** How far down the sheet has to be pulled before letting go closes it. */
const DISMISS_DISTANCE_PX = 72

const props = defineProps<{ open: boolean; label: string; canReset: boolean }>()

const emit = defineEmits<{ close: []; reset: [] }>()

const { t } = useI18n()

const panel = ref<HTMLElement | null>(null)
const dragOffset = ref(0)
let dragStart: number | null = null

const dragStyle = computed(() => (dragOffset.value > 0 ? { transform: `translateY(${dragOffset.value}px)`, transition: 'none' } : undefined))

function close() {
  emit('close')
}

function reset() {
  emit('reset')
}

function onPointerDown(event: PointerEvent) {
  if (!event.isPrimary) return
  dragStart = event.clientY
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  if (dragStart !== null) dragOffset.value = Math.max(0, event.clientY - dragStart)
}

function onPointerUp() {
  const dismissed = dragOffset.value > DISMISS_DISTANCE_PX
  dragStart = null
  dragOffset.value = 0
  if (dismissed) close()
}

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    await nextTick()
    panel.value?.focus({ preventScroll: true })
  },
)
</script>

<template>
  <!-- Nothing dims or blocks the page behind: the reader watches it change while choosing. -->
  <Transition name="app-reader-sheet">
    <section
      v-if="open"
      ref="panel"
      role="dialog"
      tabindex="-1"
      :aria-label="label"
      class="app-chrome fixed inset-x-0 bottom-0 z-50 mx-auto flex h-[max(50dvh,18rem)] max-h-[85dvh] w-full max-w-xl flex-col rounded-t-2xl border-t border-border bg-card pb-(--app-safe-bottom) text-card-foreground shadow-2xl outline-none"
      :style="dragStyle"
    >
      <div
        class="relative flex h-11 shrink-0 touch-none items-center justify-center"
        data-testid="app-reader-sheet-handle"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
      >
        <button
          v-if="canReset"
          type="button"
          class="absolute start-2 flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-muted-foreground active:bg-muted"
          data-testid="app-reader-reset"
          @pointerdown.stop
          @click="reset"
        >
          <RotateCcw :size="14" aria-hidden="true" />
          {{ t('bookorbitpp.readerChrome.settings.reset') }}
        </button>
        <span aria-hidden="true" class="h-1 w-9 rounded-full bg-border" />
        <button
          type="button"
          class="absolute end-1 flex size-10 items-center justify-center rounded-full active:bg-muted"
          :aria-label="t('reader.settings.close')"
          @pointerdown.stop
          @click="close"
        >
          <X :size="18" aria-hidden="true" />
        </button>
      </div>
      <slot />
    </section>
  </Transition>
</template>

<style scoped>
.app-reader-sheet-enter-active,
.app-reader-sheet-leave-active {
  transition: transform 220ms cubic-bezier(0.32, 0.72, 0, 1);
}

.app-reader-sheet-enter-from,
.app-reader-sheet-leave-to {
  transform: translateY(100%);
}

@media (prefers-reduced-motion: reduce) {
  .app-reader-sheet-enter-active,
  .app-reader-sheet-leave-active {
    transition: none;
  }
}
</style>
