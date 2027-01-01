<script setup lang="ts">
import { computed, nextTick, ref, watch, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { ALargeSmall, BookUser, ChevronLeft, ChevronRight, Headphones, List, MessagesSquare, Search } from '@lucide/vue'
import { formatPercent } from '@/i18n/formatters'
import { parseGoTo } from '../lib/page-footer'

/** Past this many chapters the marks on the line run together and say nothing. */
const MAX_CHAPTER_MARKS = 40

const props = defineProps<{
  chapterTitle: string
  fraction: number
  sectionIndex: number
  totalSections: number
  sectionFractions: number[]
  locationTotal: number
  navigationLocked: boolean
  isPinned: boolean
  listenAvailable: boolean
  listening: boolean
  companionAvailable: boolean
  companionOpen: boolean
  storyGuideAvailable: boolean
  storyGuideOpen: boolean
}>()

const emit = defineEmits<{
  prevSection: []
  nextSection: []
  seek: [fraction: number]
  openContents: []
  openSearch: []
  listen: []
  toggleCompanion: []
  toggleStoryGuide: []
  openDisplay: []
}>()

interface BarAction {
  id: string
  label: string
  icon: Component
  active?: boolean
  run: () => void
}

const { t } = useI18n()

const actions = computed<BarAction[]>(() => {
  const list: BarAction[] = [
    { id: 'contents', label: t('bookorbitpp.readerChrome.controls.contents'), icon: List, run: () => emit('openContents') },
    { id: 'search', label: t('common.search'), icon: Search, run: () => emit('openSearch') },
  ]
  if (props.listenAvailable) {
    list.push({ id: 'listen', label: t('reader.header.listen'), icon: Headphones, active: props.listening, run: () => emit('listen') })
  }
  if (props.companionAvailable) {
    list.push({
      id: 'companion',
      label: t('bookorbitpp.readerChrome.controls.companion'),
      icon: MessagesSquare,
      active: props.companionOpen,
      run: () => emit('toggleCompanion'),
    })
  }
  if (props.storyGuideAvailable) {
    list.push({
      id: 'storyGuide',
      label: t('bookorbitpp.readerChrome.controls.storyGuide'),
      icon: BookUser,
      active: props.storyGuideOpen,
      run: () => emit('toggleStoryGuide'),
    })
  }
  list.push({ id: 'display', label: t('bookorbitpp.readerChrome.controls.display'), icon: ALargeSmall, run: () => emit('openDisplay') })
  return list
})

function runAction(action: BarAction) {
  action.run()
}

// Dragging only previews the place; the book moves once the finger lifts, rather than at every step.
const dragFraction = ref<number | null>(null)
const shownFraction = computed(() => dragFraction.value ?? props.fraction)
const position = computed(() => {
  const percent = formatPercent(shownFraction.value)
  if (props.locationTotal <= 0) return percent
  const page = Math.min(props.locationTotal, Math.floor(shownFraction.value * props.locationTotal) + 1)
  return t('bookorbitpp.readerChrome.controls.position', { percent, page, total: props.locationTotal })
})

const chapterMarks = computed(() => {
  const marks = props.sectionFractions.filter((mark) => mark > 0 && mark < 1)
  return marks.length <= MAX_CHAPTER_MARKS ? marks : []
})

const canGoBack = computed(() => props.sectionIndex > 0 && !props.navigationLocked)
const canGoForward = computed(() => (props.totalSections <= 0 || props.sectionIndex < props.totalSections - 1) && !props.navigationLocked)

function onDrag(event: Event) {
  dragFraction.value = Number((event.target as HTMLInputElement).value)
}

function onDragEnd(event: Event) {
  dragFraction.value = null
  if (!props.navigationLocked) emit('seek', Number((event.target as HTMLInputElement).value))
}

function prevSection() {
  emit('prevSection')
}

function nextSection() {
  emit('nextSection')
}

const goToOpen = ref(false)
const goToValue = ref('')
const goToInput = ref<HTMLInputElement | null>(null)

async function openGoTo() {
  goToValue.value = ''
  goToOpen.value = true
  await nextTick()
  goToInput.value?.focus()
}

function closeGoTo() {
  goToOpen.value = false
}

function submitGoTo() {
  const target = parseGoTo(goToValue.value, props.locationTotal)
  goToOpen.value = false
  if (target !== null && !props.navigationLocked) emit('seek', target)
}

watch(
  () => props.navigationLocked,
  (locked) => {
    if (!locked) return
    dragFraction.value = null
    goToOpen.value = false
  },
)
</script>

<template>
  <footer
    class="app-chrome z-50 shrink-0 border-t border-border bg-card pb-(--app-safe-bottom) text-foreground"
    :class="isPinned ? 'relative' : 'absolute inset-x-0 bottom-0'"
  >
    <div class="mx-auto max-w-2xl px-3 pt-2">
      <div class="flex h-7 items-center justify-between gap-3 px-1 text-xs">
        <span class="min-w-0 truncate text-muted-foreground">{{ chapterTitle }}</span>
        <input
          v-if="goToOpen"
          ref="goToInput"
          v-model="goToValue"
          type="text"
          enterkeyhint="go"
          class="h-7 w-28 shrink-0 rounded-full border border-border bg-background px-3 text-center text-foreground outline-none focus:border-primary"
          :placeholder="t('reader.footer.goToPlaceholder')"
          :aria-label="t('reader.footer.jumpToLocation')"
          @keydown.enter="submitGoTo"
          @keydown.esc.stop="closeGoTo"
          @blur="closeGoTo"
        />
        <button
          v-else
          type="button"
          class="h-7 shrink-0 rounded-full px-2 font-semibold tabular-nums active:bg-muted"
          :disabled="navigationLocked"
          :aria-label="t('reader.footer.jumpToLocation')"
          data-testid="app-reader-position"
          @click="openGoTo"
        >
          {{ position }}
        </button>
      </div>

      <div class="flex items-center">
        <button type="button" class="step-btn" :disabled="!canGoBack" :aria-label="t('reader.footer.previousSection')" @click="prevSection">
          <ChevronLeft :size="20" aria-hidden="true" />
        </button>
        <div class="relative flex h-10 min-w-0 flex-1 items-center">
          <input
            type="range"
            min="0"
            max="1"
            step="0.001"
            class="scrubber"
            :value="shownFraction"
            :disabled="navigationLocked"
            :aria-label="t('bookorbitpp.readerChrome.controls.scrubber')"
            :aria-valuetext="position"
            :style="{ '--fill': `${shownFraction * 100}%` }"
            @input="onDrag"
            @change="onDragEnd"
          />
          <span
            v-for="mark in chapterMarks"
            :key="mark"
            aria-hidden="true"
            class="pointer-events-none absolute top-1/2 h-1 w-0.5 -translate-y-1/2 bg-card"
            :style="{ insetInlineStart: `${mark * 100}%` }"
          />
        </div>
        <button type="button" class="step-btn" :disabled="!canGoForward" :aria-label="t('reader.footer.nextSection')" @click="nextSection">
          <ChevronRight :size="20" aria-hidden="true" />
        </button>
      </div>

      <div class="flex pb-1">
        <button
          v-for="action in actions"
          :key="action.id"
          type="button"
          class="flex min-h-13 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-0.5 active:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
          :class="action.active ? 'text-primary' : ''"
          :aria-pressed="action.active"
          :data-action="action.id"
          @click="runAction(action)"
        >
          <component :is="action.icon" :size="20" aria-hidden="true" />
          <span class="max-w-full truncate text-[11px] leading-none font-medium">{{ action.label }}</span>
        </button>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.step-btn {
  display: flex;
  width: 2.5rem;
  height: 2.5rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
}

.step-btn:active {
  background: var(--muted);
}

.step-btn:disabled {
  opacity: 0.3;
}

.scrubber {
  appearance: none;
  width: 100%;
  height: 2.5rem;
  background: transparent;
}

.scrubber::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 999px;
  background: linear-gradient(to right, var(--primary) var(--fill), var(--border) var(--fill));
}

.scrubber:dir(rtl)::-webkit-slider-runnable-track {
  background: linear-gradient(to left, var(--primary) var(--fill), var(--border) var(--fill));
}

.scrubber::-webkit-slider-thumb {
  position: relative;
  z-index: 1;
  appearance: none;
  width: 18px;
  height: 18px;
  margin-top: -7px;
  border-radius: 999px;
  background: var(--primary);
}

.scrubber:focus-visible {
  outline: 2px solid var(--primary);
  border-radius: 999px;
}
</style>
