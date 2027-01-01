<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus } from '@lucide/vue'
import { PAGE_FOOTER_PROGRESS, isPageFooterProgress, type PageFooterStat } from '@bookorbit/types'
import ReaderSegmentedControl from '@/features/reader/shared/components/ReaderSegmentedControl.vue'
import ReaderSwitchRow from './ReaderSwitchRow.vue'
import {
  PAGE_FOOTER_SLOTS,
  PAGE_FOOTER_STAT_OPTIONS,
  PAGE_FOOTER_STYLES,
  formatPageFooterStat,
  isPageFooterStyle,
  pageFooterProgressFraction,
  pageFooterStatLabelKey,
  pageFooterStyleSettings,
  placePageFooterStat,
  type PageFooterContext,
  type PageFooterLayout,
  type PageFooterSettings,
  type PageFooterSlot,
  type PageFooterStyle,
  type PageFooterTranslate,
} from '../lib/page-footer'

const props = defineProps<{
  layout: PageFooterLayout
  /** Real figures from the open book, so every choice shows what it would say on this page. */
  context: PageFooterContext
}>()

const emit = defineEmits<{ update: [patch: Partial<PageFooterSettings>] }>()

const { t } = useI18n()

const activeSlot = ref<PageFooterSlot>('left')
const statsHeadingId = useId()

function sample(stat: PageFooterStat): string {
  return formatPageFooterStat(stat, props.context, t as unknown as PageFooterTranslate)
}

const slots = computed(() =>
  PAGE_FOOTER_SLOTS.map((slot) => {
    const stat = props.layout[slot]
    const statLabel = t(pageFooterStatLabelKey(stat))
    return {
      slot,
      name: `${t(`bookorbitpp.readerChrome.footer.slot.${slot}`)}: ${statLabel}`,
      text: stat === 'none' ? '' : sample(stat) || statLabel,
      active: activeSlot.value === slot,
    }
  }),
)

const stats = computed(() =>
  PAGE_FOOTER_STAT_OPTIONS.map((stat) => ({
    stat,
    label: t(pageFooterStatLabelKey(stat)),
    sample: sample(stat),
    selected: props.layout[activeSlot.value] === stat,
  })),
)

const styles = computed(() =>
  PAGE_FOOTER_STYLES.map((style) => ({
    style,
    label: t(`bookorbitpp.readerChrome.footer.style.${style.id}`),
    selected: isPageFooterStyle(props.layout, style),
  })),
)

const progressOptions = computed(() =>
  PAGE_FOOTER_PROGRESS.map((value) => ({ value, label: t(`bookorbitpp.readerChrome.footer.progressOption.${value}`) })),
)
const progress = computed(() => pageFooterProgressFraction(props.layout, props.context))

function selectSlot(slot: PageFooterSlot) {
  activeSlot.value = slot
}

function selectStat(stat: PageFooterStat) {
  emit('update', placePageFooterStat(props.layout, activeSlot.value, stat))
}

function selectStyle(style: PageFooterStyle) {
  emit('update', pageFooterStyleSettings(style))
}

function setProgress(value: string) {
  if (isPageFooterProgress(value)) emit('update', { footerProgress: value })
}

function setShown(shown: boolean) {
  emit('update', { footerHidden: !shown })
}

function setTitleShown(shown: boolean) {
  emit('update', { chapterTitleHidden: !shown })
}

const headingClass = 'mb-2 text-xs font-semibold text-muted-foreground'
const choiceClass = 'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
</script>

<template>
  <div class="space-y-3" data-testid="page-footer-editor">
    <ReaderSwitchRow
      :label="t('bookorbitpp.readerChrome.footer.show')"
      :hint="t('bookorbitpp.readerChrome.footer.appliesToAll')"
      :model-value="!layout.hidden"
      @update:model-value="setShown"
    />

    <template v-if="!layout.hidden">
      <!-- Stays in view while the choices scroll, so each one is seen where it lands. -->
      <div class="sticky -top-2 z-10 -mx-1 bg-card px-1 py-1">
        <div class="rounded-xl border border-border bg-background p-2">
          <div class="grid grid-cols-3 gap-1.5" role="group" :aria-label="t('bookorbitpp.readerChrome.footer.preview')">
            <button
              v-for="entry in slots"
              :key="entry.slot"
              type="button"
              class="flex h-11 min-w-0 items-center justify-center rounded-lg border px-2 text-xs tabular-nums"
              :class="[choiceClass, entry.active ? 'border-foreground text-foreground' : 'border-dashed border-border text-muted-foreground']"
              :aria-pressed="entry.active"
              :aria-label="entry.name"
              :data-footer-slot="entry.slot"
              @click="selectSlot(entry.slot)"
            >
              <span v-if="entry.text" class="line-clamp-2 leading-4">{{ entry.text }}</span>
              <Plus v-else :size="14" aria-hidden="true" />
            </button>
          </div>
          <div
            v-if="progress !== null"
            class="mx-1 mt-2 h-0.5 overflow-hidden rounded-full bg-foreground/20"
            data-testid="page-footer-editor-progress"
          >
            <div class="h-full rounded-full bg-foreground/80" :style="{ width: `${progress * 100}%` }" />
          </div>
        </div>
      </div>

      <div class="grid grid-cols-4 gap-1.5" role="group" :aria-label="t('bookorbitpp.readerChrome.footer.styles')">
        <button
          v-for="entry in styles"
          :key="entry.style.id"
          type="button"
          class="h-9 min-w-0 truncate rounded-full px-2 text-[13px] font-medium"
          :class="[choiceClass, entry.selected ? 'bg-foreground text-background' : 'bg-muted text-foreground']"
          :aria-pressed="entry.selected"
          :data-footer-style="entry.style.id"
          @click="selectStyle(entry.style)"
        >
          {{ entry.label }}
        </button>
      </div>

      <div>
        <p :id="statsHeadingId" :class="headingClass">{{ t(`bookorbitpp.readerChrome.footer.choose.${activeSlot}`) }}</p>
        <div class="grid grid-cols-2 gap-1.5" role="group" :aria-labelledby="statsHeadingId">
          <button
            v-for="option in stats"
            :key="option.stat"
            type="button"
            class="flex min-h-12 min-w-0 flex-col items-start justify-center rounded-lg px-3 py-1.5 text-start"
            :class="[choiceClass, option.selected ? 'bg-foreground text-background' : 'bg-muted text-foreground']"
            :aria-pressed="option.selected"
            :data-footer-stat="option.stat"
            @click="selectStat(option.stat)"
          >
            <span class="max-w-full truncate text-[13px] leading-4 font-medium">{{ option.label }}</span>
            <span v-if="option.sample" class="max-w-full truncate text-[11px] leading-4 opacity-70">{{ option.sample }}</span>
          </button>
        </div>
      </div>

      <div>
        <p :class="headingClass">{{ t('bookorbitpp.readerChrome.footer.progress') }}</p>
        <ReaderSegmentedControl
          :options="progressOptions"
          :model-value="layout.progress"
          :aria-label="t('bookorbitpp.readerChrome.footer.progress')"
          @update:model-value="setProgress"
        />
      </div>
    </template>

    <ReaderSwitchRow
      :label="t('bookorbitpp.readerChrome.footer.chapterTitle')"
      :model-value="!layout.titleHidden"
      @update:model-value="setTitleShown"
    />
  </div>
</template>
