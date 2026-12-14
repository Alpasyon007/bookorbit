<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDocumentVisibility, usePreferredReducedMotion } from '@vueuse/core'
import { AlertCircle, ChevronLeft, ChevronRight, Loader2, Pause, Play, Share2, X } from '@lucide/vue'
import { toast } from 'vue-sonner'
import type { YearReviewResponse } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { useStoryPlayer } from '../composables/useStoryPlayer'
import type { YearReviewStatus } from '../composables/useYearReview'
import { useYearReviewShare } from '../composables/useYearReviewShare'
import { accentCss } from '../lib/accent-color'
import { yearReviewCardIds } from '../lib/year-review-cards'
import { yearReviewCardContent } from '../lib/year-review-content'
import YearReviewCard from './YearReviewCard.vue'

const props = defineProps<{
  year: number
  years: number[]
  review: YearReviewResponse | null
  status: YearReviewStatus
}>()

const emit = defineEmits<{
  close: []
  changeYear: [year: number]
  retry: []
}>()

const TAP_SLOP_PX = 12
const SWIPE_PX = 50
const HOLD_MS = 220
const PREVIOUS_ZONE = 0.3

const { t } = useI18n()
const yearSelectId = useId()
const hintId = useId()
const root = useTemplateRef<HTMLElement>('root')
const reducedMotion = usePreferredReducedMotion()
const visibility = useDocumentVisibility()
const { busy: sharing, share } = useYearReviewShare()

const cards = computed(() =>
  props.review && props.status === 'ready' ? yearReviewCardIds(props.review).map((id) => yearReviewCardContent(id, props.review!, t)) : [],
)

const player = useStoryPlayer({
  count: () => cards.value.length,
  autoplay: () => reducedMotion.value !== 'reduce',
  blocked: () => visibility.value === 'hidden' || sharing.value,
})
const { index, progress, paused, finished, isFirst, isLast } = player

const current = computed(() => cards.value[index.value] ?? null)
const reduce = computed(() => reducedMotion.value === 'reduce')
const showPlay = computed(() => paused.value || finished.value)
const glowStyle = computed(() => ({
  backgroundImage: `radial-gradient(120% 70% at 50% 0%, color-mix(in oklch, ${accentCss(current.value?.hue ?? 0)} 32%, transparent), transparent 72%)`,
}))
const slideLabel = computed(() =>
  current.value ? t('bookorbitpp.yearReview.slideLabel', { current: index.value + 1, total: cards.value.length, title: current.value.eyebrow }) : '',
)
const progressLabel = computed(() => t('bookorbitpp.yearReview.progressLabel', { current: index.value + 1, total: cards.value.length }))
const statusMessage = computed(() => {
  if (props.status === 'unavailable') return t('bookorbitpp.yearReview.unavailable')
  if (props.status === 'invalid-year') return t('bookorbitpp.yearReview.invalidYear', { year: props.year })
  return t('bookorbitpp.yearReview.error')
})

watch(
  () => props.review,
  () => player.goTo(0),
)

function segmentWidth(position: number): string {
  if (position < index.value) return '100%'
  if (position > index.value) return '0%'
  return `${Math.round(progress.value * 1000) / 10}%`
}

let pointerStart: { id: number; x: number; y: number } | null = null
let holdTimer: ReturnType<typeof setTimeout> | null = null

function clearHold(): void {
  if (holdTimer !== null) clearTimeout(holdTimer)
  holdTimer = null
}

function handlePointerDown(event: PointerEvent): void {
  if (event.button !== 0) return
  pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY }
  clearHold()
  holdTimer = setTimeout(player.hold, HOLD_MS)
}

function handlePointerUp(event: PointerEvent): void {
  clearHold()
  const start = pointerStart
  pointerStart = null
  const wasHolding = player.holding.value
  player.release()
  if (!start || start.id !== event.pointerId || wasHolding) return

  const dx = event.clientX - start.x
  const dy = event.clientY - start.y
  if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
    if (dx < 0) player.next()
    else player.prev()
    return
  }
  if (Math.abs(dx) > TAP_SLOP_PX || Math.abs(dy) > TAP_SLOP_PX) return

  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  if (event.clientX - rect.left < rect.width * PREVIOUS_ZONE) player.prev()
  else player.next()
}

function handlePointerCancel(): void {
  clearHold()
  pointerStart = null
  player.release()
}

function handleContextMenu(event: Event): void {
  event.preventDefault()
}

function focusables(): HTMLElement[] {
  return [...(root.value?.querySelectorAll<HTMLElement>('button:not([disabled]), select:not([disabled])') ?? [])]
}

function trapFocus(event: KeyboardEvent): void {
  const items = focusables()
  if (!items.length) return
  const first = items[0]!
  const last = items[items.length - 1]!
  const active = document.activeElement
  if (event.shiftKey && (active === first || active === root.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

function handleKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  const inSelect = target?.tagName === 'SELECT'
  switch (event.key) {
    case 'Escape':
      event.preventDefault()
      emit('close')
      return
    case 'Tab':
      trapFocus(event)
      return
    case 'ArrowRight':
    case 'PageDown':
      if (inSelect) return
      event.preventDefault()
      player.next()
      return
    case 'ArrowLeft':
    case 'PageUp':
      if (inSelect) return
      event.preventDefault()
      player.prev()
      return
    case 'Home':
      if (inSelect) return
      event.preventDefault()
      player.goTo(0)
      return
    case 'End':
      if (inSelect) return
      event.preventDefault()
      player.goTo(cards.value.length - 1)
      return
    case ' ':
    case 'k':
      if (target?.closest('button, select')) return
      event.preventDefault()
      player.togglePause()
  }
}

function handlePrev(): void {
  player.prev()
}

function handleNext(): void {
  player.next()
}

function handleTogglePause(): void {
  player.togglePause()
}

function handleClose(): void {
  emit('close')
}

function handleRetry(): void {
  emit('retry')
}

function handleYearChange(event: Event): void {
  const year = Number((event.target as HTMLSelectElement).value)
  if (Number.isInteger(year) && year !== props.year) emit('changeYear', year)
}

async function handleShare(): Promise<void> {
  if (!current.value || sharing.value) return
  try {
    const outcome = await share(current.value, props.year)
    if (outcome === 'downloaded') toast.success(t('bookorbitpp.yearReview.downloaded'))
  } catch {
    toast.error(t('bookorbitpp.yearReview.shareFailed'))
  }
}

let previousFocus: HTMLElement | null = null

onMounted(() => {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  root.value?.focus({ preventScroll: true })
})

onBeforeUnmount(() => {
  clearHold()
  previousFocus?.focus({ preventScroll: true })
})
</script>

<template>
  <div
    ref="root"
    class="fixed inset-0 z-50 flex items-center justify-center bg-background outline-none sm:bg-scrim sm:backdrop-blur-md"
    role="dialog"
    aria-modal="true"
    :aria-label="t('bookorbitpp.yearReview.titleWithYear', { year })"
    :aria-describedby="hintId"
    tabindex="-1"
    @keydown="handleKeydown"
  >
    <p :id="hintId" class="sr-only">{{ t('bookorbitpp.yearReview.keyboardHint') }}</p>

    <div class="flex size-full items-center justify-center gap-4 sm:size-auto">
      <Button
        variant="ghost"
        size="icon-lg"
        class="shrink-0 rounded-full max-sm:sr-only"
        :disabled="isFirst || !cards.length"
        :aria-label="t('bookorbitpp.yearReview.previous')"
        @click="handlePrev"
      >
        <ChevronLeft class="size-6" />
      </Button>

      <section
        class="relative flex h-dvh w-full flex-col overflow-hidden bg-card text-card-foreground sm:aspect-[9/16] sm:h-[min(92dvh,880px)] sm:w-auto sm:rounded-3xl sm:border sm:shadow-2xl"
      >
        <div
          class="pointer-events-none absolute inset-0"
          :class="reduce ? '' : 'transition-[background-image] duration-500'"
          :style="glowStyle"
          aria-hidden="true"
        />

        <header class="relative z-10 flex flex-col gap-3 px-4 pt-[max(env(safe-area-inset-top),0.75rem)]">
          <div v-if="cards.length" class="flex gap-1" role="group" :aria-label="progressLabel">
            <div v-for="(card, position) in cards" :key="card.id" class="h-1 flex-1 overflow-hidden rounded-full bg-foreground/20" aria-hidden="true">
              <div class="h-full rounded-full bg-foreground" :style="{ width: segmentWidth(position) }" />
            </div>
          </div>

          <div class="flex items-center gap-1.5">
            <label :for="yearSelectId" class="sr-only">{{ t('bookorbitpp.yearReview.yearPicker') }}</label>
            <select
              :id="yearSelectId"
              class="h-8 rounded-md border border-border/60 bg-background/70 px-2 text-sm font-semibold text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              :value="year"
              @change="handleYearChange"
            >
              <option v-for="option in years" :key="option" :value="option">{{ option }}</option>
            </select>
            <span class="flex-1" />
            <Button
              variant="ghost"
              size="icon-sm"
              :disabled="!cards.length"
              :aria-label="showPlay ? t('bookorbitpp.yearReview.play') : t('bookorbitpp.yearReview.pause')"
              @click="handleTogglePause"
            >
              <Play v-if="showPlay" />
              <Pause v-else />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              :disabled="!current || sharing"
              :aria-label="t('bookorbitpp.yearReview.share')"
              @click="handleShare"
            >
              <Loader2 v-if="sharing" class="animate-spin" />
              <Share2 v-else />
            </Button>
            <Button variant="ghost" size="icon-sm" :aria-label="t('bookorbitpp.yearReview.close')" @click="handleClose">
              <X />
            </Button>
          </div>
        </header>

        <div
          class="relative min-h-0 flex-1 touch-pan-y select-none"
          data-testid="year-review-stage"
          @pointerdown="handlePointerDown"
          @pointerup="handlePointerUp"
          @pointercancel="handlePointerCancel"
          @pointerleave="handlePointerCancel"
          @contextmenu="handleContextMenu"
        >
          <Transition :name="reduce ? undefined : 'year-review-card'" mode="out-in">
            <YearReviewCard v-if="current" :key="current.id" :content="current" :label="slideLabel" />
            <div v-else-if="status === 'loading'" class="flex h-full flex-col items-center justify-center gap-3 text-muted-foreground" role="status">
              <Loader2 class="size-7 animate-spin" aria-hidden="true" />
              <p class="text-sm">{{ t('bookorbitpp.yearReview.loading') }}</p>
            </div>
            <div v-else class="flex h-full flex-col items-center justify-center gap-4 px-8 text-center" role="alert">
              <AlertCircle class="size-8 text-muted-foreground" aria-hidden="true" />
              <p class="text-sm text-muted-foreground">{{ statusMessage }}</p>
              <Button v-if="status === 'error'" variant="outline" size="sm" @click="handleRetry">
                {{ t('bookorbitpp.yearReview.retry') }}
              </Button>
            </div>
          </Transition>
        </div>

        <p class="sr-only" aria-live="polite">{{ slideLabel }}</p>
      </section>

      <Button
        variant="ghost"
        size="icon-lg"
        class="shrink-0 rounded-full max-sm:sr-only"
        :disabled="(isLast && finished) || !cards.length"
        :aria-label="t('bookorbitpp.yearReview.next')"
        @click="handleNext"
      >
        <ChevronRight class="size-6" />
      </Button>
    </div>
  </div>
</template>

<style scoped>
.year-review-card-enter-active,
.year-review-card-leave-active {
  transition:
    opacity 180ms ease,
    transform 180ms ease;
}

.year-review-card-enter-from {
  opacity: 0;
  transform: translateX(12px);
}

.year-review-card-leave-to {
  opacity: 0;
  transform: translateX(-12px);
}

@media (prefers-reduced-motion: reduce) {
  .year-review-card-enter-active,
  .year-review-card-leave-active {
    transition: none;
  }
}
</style>
