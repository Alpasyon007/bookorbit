<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PageFooterStat } from '@bookorbit/types'
import {
  formatPageFooterStat,
  pageFooterProgressFraction,
  type PageFooterContext,
  type PageFooterLayout,
  type PageFooterTranslate,
} from '../lib/page-footer'

const props = defineProps<{
  layout: PageFooterLayout
  context: PageFooterContext
  /** Space kept at each side of the text, as a percentage, so the lines start where the text does. */
  sideMargin: number
  maxWidth: number
}>()

const emit = defineEmits<{ tap: [] }>()

const { t } = useI18n()

const frameStyle = computed(() => ({ paddingInline: `${Math.max(props.sideMargin, 4)}%` }))
const lineStyle = computed(() => ({ maxWidth: `${props.maxWidth}px` }))
const progress = computed(() => pageFooterProgressFraction(props.layout, props.context))

function text(stat: PageFooterStat): string {
  return formatPageFooterStat(stat, props.context, t as unknown as PageFooterTranslate)
}

const left = computed(() => text(props.layout.left))
const center = computed(() => text(props.layout.center))
const right = computed(() => text(props.layout.right))

/** Beside a centred figure both sides share the room evenly; alone, only a chapter title gives way. */
function sideClass(stat: PageFooterStat): string {
  if (center.value) return 'min-w-0 flex-1 basis-0'
  return stat === 'chapterTitle' ? 'min-w-0' : 'shrink-0'
}

function onTap() {
  emit('tap')
}
</script>

<template>
  <div
    v-if="!layout.titleHidden && context.chapterTitle"
    class="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-8 items-center text-[11px] text-muted-foreground select-none"
    :style="frameStyle"
    data-testid="app-page-title"
  >
    <p class="mx-auto w-full truncate text-center" :style="lineStyle">{{ context.chapterTitle }}</p>
  </div>

  <div
    v-if="!layout.hidden"
    class="pointer-events-auto absolute inset-x-0 bottom-0 z-10 flex h-8 items-center text-[11px] text-muted-foreground select-none"
    :style="frameStyle"
    data-testid="app-page-footer"
    @click.stop="onTap"
  >
    <div class="mx-auto w-full" :style="lineStyle">
      <div class="flex items-center justify-between gap-3 leading-4 tabular-nums">
        <span class="truncate text-start" :class="sideClass(layout.left)">{{ left }}</span>
        <span v-if="center" class="min-w-0 truncate text-center">{{ center }}</span>
        <span class="truncate text-end" :class="sideClass(layout.right)">{{ right }}</span>
      </div>
      <div v-if="progress !== null" class="mt-1 h-0.5 overflow-hidden rounded-full bg-foreground/20" data-testid="app-page-progress">
        <div class="h-full rounded-full bg-foreground/80" :style="{ width: `${progress * 100}%` }" />
      </div>
    </div>
  </div>
</template>
