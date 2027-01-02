<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Moon, Sun } from '@lucide/vue'
import { useMediaQuery } from '@vueuse/core'
import {
  EPUB_FONT_SIZE_MAX,
  EPUB_FONT_SIZE_MIN,
  EPUB_LETTER_SPACING_MAX,
  EPUB_PARAGRAPH_SPACING_MAX,
  EPUB_PARAGRAPH_SPACING_MIN,
  EPUB_TEXT_INDENT_MAX,
  EPUB_WORD_SPACING_MAX,
} from '@bookorbit/types'
import ReaderSegmentedControl from '@/features/reader/shared/components/ReaderSegmentedControl.vue'
import { themes } from '@/features/reader/epub/constants/themes'
import type { ReaderState } from '@/features/reader/epub/composables/useReaderState'
import type { useCustomFonts } from '@/features/reader/epub/composables/useCustomFonts'
import { formatNumber } from '@/i18n/formatters'
import PageFooterEditor from './PageFooterEditor.vue'
import PageTurnSettings from './PageTurnSettings.vue'
import ReaderStepper from './ReaderStepper.vue'
import ReaderSwitchRow from './ReaderSwitchRow.vue'
import { useFontChoices, type FontChoice, type FontStyleChoice } from '../composables/useFontChoices'
import type { PageFooterContext, PageFooterLayout, PageFooterSettings } from '../lib/page-footer'
import type { PageTurnStyle, TapZoneLayout } from '../lib/page-turning'

type SettingsTab = 'theme' | 'text' | 'layout' | 'footer'

const props = defineProps<{
  state: ReaderState
  customFonts?: ReturnType<typeof useCustomFonts>
  isFixedLayout: boolean
  controlsPinned: boolean
  pageFooter: PageFooterLayout
  footerContext: PageFooterContext
  turnStyle: PageTurnStyle
  tapZones: TapZoneLayout
}>()

const emit = defineEmits<{
  update: [partial: Partial<ReaderState>]
  updatePageFooter: [patch: Partial<PageFooterSettings>]
  'update:controlsPinned': [pinned: boolean]
  'update:turnStyle': [style: PageTurnStyle]
  'update:tapZones': [layout: TapZoneLayout]
}>()

const { t } = useI18n()

const activeTab = ref<SettingsTab>('theme')

// Image-based books bring their own type and pages, so there is nothing to set on the other two tabs.
const tabIds = computed<SettingsTab[]>(() => (props.isFixedLayout ? ['theme', 'layout'] : ['theme', 'text', 'layout', 'footer']))
const tabs = computed(() => tabIds.value.map((id) => ({ id, label: t(`bookorbitpp.readerChrome.settings.tab.${id}`) })))
const shownTab = computed<SettingsTab>(() => (tabIds.value.includes(activeTab.value) ? activeTab.value : 'theme'))

function selectTab(tab: SettingsTab) {
  activeTab.value = tab
}

const modeOptions = computed(() => [
  { value: 'light', label: t('reader.settings.mode.light'), icon: Sun },
  { value: 'dark', label: t('reader.settings.mode.dark'), icon: Moon },
])
const flowOptions = computed(() => [
  { value: 'paginated', label: t('reader.settings.flow.paginated') },
  { value: 'scrolled', label: t('reader.settings.flow.scrolled') },
])
const spreadOptions = computed(() => [
  { value: 'auto', label: t('reader.settings.spread.bookDefault') },
  { value: 'none', label: t('reader.settings.spread.singlePage') },
])

const swatches = computed(() => themes.map((theme) => ({ ...theme, mode: props.state.isDark ? theme.dark : theme.light })))

function setMode(value: string) {
  emit('update', { isDark: value === 'dark' })
}

function setTheme(themeName: string) {
  emit('update', { themeName })
}

const { fonts, styles, stylePreview } = useFontChoices(
  () => props.state,
  () => props.customFonts,
)

function setFont(font: FontChoice) {
  emit('update', font.update)
}

function setFontStyle(style: FontStyleChoice) {
  emit('update', { fontWeight: style.variant.weight, fontStyle: style.variant.style })
}

type NumericKey =
  'fontSize' | 'lineHeight' | 'paragraphSpacing' | 'letterSpacing' | 'wordSpacing' | 'textIndent' | 'gap' | 'maxInlineSize' | 'maxColumnCount'

interface StepSetting {
  key: NumericKey
  label: string
  min: number
  max: number
  step: number
  format: (value: number) => string
  /** One step below the minimum hands the setting back to the book's own styling. */
  bookDefault?: boolean
}

function em(value: number): string {
  return t('reader.settings.emValue', { value: formatNumber(value, { maximumFractionDigits: 2 }) })
}

function plain(value: number): string {
  return formatNumber(value)
}

const sizeStep = computed<StepSetting>(() => ({
  key: 'fontSize',
  label: t('reader.settings.textSize'),
  min: EPUB_FONT_SIZE_MIN,
  max: EPUB_FONT_SIZE_MAX,
  step: 1,
  format: plain,
}))

const spacingSteps = computed<StepSetting[]>(() => [
  {
    key: 'lineHeight',
    label: t('reader.settings.lineSpacing'),
    min: 0.8,
    max: 3,
    step: 0.1,
    format: (value) => formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  },
  {
    key: 'paragraphSpacing',
    label: t('reader.settings.paragraphSpacing'),
    min: EPUB_PARAGRAPH_SPACING_MIN,
    max: EPUB_PARAGRAPH_SPACING_MAX,
    step: 0.2,
    format: (value) => (value === EPUB_PARAGRAPH_SPACING_MIN ? t('reader.settings.bookDefault') : em(value)),
  },
  { key: 'textIndent', label: t('reader.settings.textIndent'), min: 0, max: EPUB_TEXT_INDENT_MAX, step: 0.5, format: em, bookDefault: true },
  {
    key: 'letterSpacing',
    label: t('reader.settings.letterSpacing'),
    min: 0,
    max: EPUB_LETTER_SPACING_MAX,
    step: 0.01,
    format: em,
    bookDefault: true,
  },
  { key: 'wordSpacing', label: t('reader.settings.wordSpacing'), min: 0, max: EPUB_WORD_SPACING_MAX, step: 0.05, format: em, bookDefault: true },
])

// Line length and columns only bind once the screen is wider than one line of text, so a phone held
// upright is not offered controls that change nothing.
const isWide = useMediaQuery('(min-width: 640px)')
const isWideLandscape = useMediaQuery('(min-width: 640px) and (orientation: landscape)')

const layoutSteps = computed<StepSetting[]>(() => {
  const steps: StepSetting[] = [
    {
      key: 'gap',
      label: t('bookorbitpp.readerChrome.settings.margins'),
      min: 0,
      max: 0.3,
      step: 0.01,
      format: (value) => t('reader.settings.percent', { value: Math.round(value * 100) }),
    },
  ]
  if (isWide.value) {
    steps.push({
      key: 'maxInlineSize',
      label: t('bookorbitpp.readerChrome.settings.lineLength'),
      min: 400,
      max: 1600,
      step: 40,
      format: (value) => t('reader.settings.pixels', { value }),
    })
  }
  if (isWideLandscape.value) {
    steps.push({ key: 'maxColumnCount', label: t('reader.settings.columns'), min: 1, max: 4, step: 1, format: plain })
  }
  return steps
})

function stepText(setting: StepSetting): string {
  const value = props.state[setting.key]
  return value === null ? t('reader.settings.bookDefault') : setting.format(value)
}

function canDecrease(setting: StepSetting): boolean {
  const value = props.state[setting.key]
  return value !== null && (value > setting.min || setting.bookDefault === true)
}

function canIncrease(setting: StepSetting): boolean {
  const value = props.state[setting.key]
  return value === null || value < setting.max
}

/** Rounded as well as bounded, since adding fractions over and over drifts. */
function bounded(value: number, setting: StepSetting): number {
  return Number(Math.min(setting.max, Math.max(setting.min, value)).toFixed(2))
}

function decrease(setting: StepSetting) {
  const value = props.state[setting.key]
  if (value === null) return
  const next = setting.bookDefault && value <= setting.min ? null : bounded(value - setting.step, setting)
  emit('update', { [setting.key]: next })
}

function increase(setting: StepSetting) {
  const value = props.state[setting.key]
  emit('update', { [setting.key]: value === null ? setting.min : bounded(value + setting.step, setting) })
}

function setJustify(justify: boolean) {
  emit('update', { justify })
}

function setHyphenate(hyphenate: boolean) {
  emit('update', { hyphenate })
}

function setFlow(value: string) {
  emit('update', { flow: value as ReaderState['flow'] })
}

function setSpread(value: string) {
  emit('update', { fixedLayoutSpread: value as ReaderState['fixedLayoutSpread'] })
}

function setControlsPinned(pinned: boolean) {
  emit('update:controlsPinned', pinned)
}

function setTurnStyle(style: PageTurnStyle) {
  emit('update:turnStyle', style)
}

function setTapZones(layout: TapZoneLayout) {
  emit('update:tapZones', layout)
}

function updatePageFooter(patch: Partial<PageFooterSettings>) {
  emit('updatePageFooter', patch)
}

const choiceClass = 'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
</script>

<template>
  <div class="flex shrink-0 gap-1 px-4 pb-2" role="tablist" :aria-label="t('reader.settings.ariaLabel')">
    <button
      v-for="tab in tabs"
      :id="`app-reader-tab-${tab.id}`"
      :key="tab.id"
      type="button"
      role="tab"
      class="h-10 min-w-0 flex-1 truncate rounded-full px-2 text-[13px] font-semibold"
      :class="[choiceClass, shownTab === tab.id ? 'bg-muted text-foreground' : 'text-muted-foreground']"
      :aria-selected="shownTab === tab.id"
      aria-controls="app-reader-tabpanel"
      @click="selectTab(tab.id)"
    >
      {{ tab.label }}
    </button>
  </div>

  <div
    id="app-reader-tabpanel"
    :key="shownTab"
    role="tabpanel"
    :aria-labelledby="`app-reader-tab-${shownTab}`"
    class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-4"
  >
    <div v-if="shownTab === 'theme'" class="space-y-4">
      <ReaderSegmentedControl
        :options="modeOptions"
        :model-value="state.isDark ? 'dark' : 'light'"
        :aria-label="t('reader.settings.modeLabel')"
        @update:model-value="setMode"
      />
      <div class="grid grid-cols-5 gap-x-2 gap-y-3" role="group" :aria-label="t('reader.settings.pageColor')">
        <button
          v-for="swatch in swatches"
          :key="swatch.name"
          type="button"
          class="min-w-0 rounded-xl text-center"
          :class="choiceClass"
          :aria-pressed="state.themeName === swatch.name"
          :aria-label="t(swatch.labelKey)"
          :data-theme-name="swatch.name"
          @click="setTheme(swatch.name)"
        >
          <span
            aria-hidden="true"
            class="flex h-12 items-center justify-center rounded-xl border-2 font-serif text-base"
            :class="state.themeName === swatch.name ? 'border-foreground' : 'border-border'"
            :style="{ background: swatch.mode.bg, color: swatch.mode.fg }"
            >Aa</span
          >
          <span class="mt-1 block truncate text-[11px] leading-4" :class="state.themeName === swatch.name ? '' : 'text-muted-foreground'">{{
            t(swatch.labelKey)
          }}</span>
        </button>
      </div>
    </div>

    <div v-else-if="shownTab === 'text'">
      <ReaderStepper
        :label="sizeStep.label"
        :value="stepText(sizeStep)"
        :can-decrease="canDecrease(sizeStep)"
        :can-increase="canIncrease(sizeStep)"
        :data-setting="sizeStep.key"
        @decrease="decrease(sizeStep)"
        @increase="increase(sizeStep)"
      />
      <div class="-mx-4 flex gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:none]" role="group" :aria-label="t('reader.settings.font')">
        <button
          v-for="font in fonts"
          :key="font.key"
          type="button"
          class="flex h-18 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-2"
          :class="[choiceClass, font.selected ? 'bg-foreground text-background' : 'bg-muted text-foreground']"
          :aria-pressed="font.selected"
          :aria-label="font.label"
          @click="setFont(font)"
        >
          <span aria-hidden="true" class="text-2xl leading-none" :style="{ fontFamily: font.preview }">Aa</span>
          <span class="max-w-full truncate text-[11px] leading-4">{{ font.label }}</span>
        </button>
      </div>
      <div
        v-if="styles.length > 0"
        class="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none]"
        role="group"
        :aria-label="t('reader.settings.fontStyle')"
      >
        <button
          v-for="style in styles"
          :key="style.key"
          type="button"
          class="h-9 shrink-0 rounded-full px-4 text-[13px]"
          :class="[choiceClass, style.selected ? 'bg-foreground text-background' : 'bg-muted text-foreground']"
          :style="{ fontFamily: stylePreview, fontWeight: style.variant.weight, fontStyle: style.variant.style }"
          :aria-pressed="style.selected"
          @click="setFontStyle(style)"
        >
          {{ style.label }}
        </button>
      </div>
      <ReaderStepper
        v-for="setting in spacingSteps"
        :key="setting.key"
        :label="setting.label"
        :value="stepText(setting)"
        :can-decrease="canDecrease(setting)"
        :can-increase="canIncrease(setting)"
        :data-setting="setting.key"
        @decrease="decrease(setting)"
        @increase="increase(setting)"
      />
      <ReaderSwitchRow :label="t('reader.settings.justifyText')" :model-value="state.justify" @update:model-value="setJustify" />
      <ReaderSwitchRow :label="t('reader.settings.hyphenation')" :model-value="state.hyphenate" @update:model-value="setHyphenate" />
    </div>

    <div v-else-if="shownTab === 'layout'">
      <template v-if="isFixedLayout">
        <ReaderSegmentedControl
          :options="spreadOptions"
          :model-value="state.fixedLayoutSpread"
          :aria-label="t('reader.settings.pageSpreads')"
          @update:model-value="setSpread"
        />
        <p class="my-2 text-xs text-muted-foreground">{{ t('reader.settings.pageSpreadsHint') }}</p>
      </template>
      <template v-else>
        <ReaderSegmentedControl
          class="mb-2"
          :options="flowOptions"
          :model-value="state.flow"
          :aria-label="t('reader.settings.readingFlow')"
          @update:model-value="setFlow"
        />
        <ReaderStepper
          v-for="setting in layoutSteps"
          :key="setting.key"
          :label="setting.label"
          :value="stepText(setting)"
          :can-decrease="canDecrease(setting)"
          :can-increase="canIncrease(setting)"
          :data-setting="setting.key"
          @decrease="decrease(setting)"
          @increase="increase(setting)"
        />
      </template>
      <PageTurnSettings
        v-if="isFixedLayout || state.flow === 'paginated'"
        :turn-style="turnStyle"
        :tap-zones="tapZones"
        @update:turn-style="setTurnStyle"
        @update:tap-zones="setTapZones"
      />
      <ReaderSwitchRow
        :label="t('bookorbitpp.readerChrome.settings.keepControls')"
        :hint="t('bookorbitpp.readerChrome.settings.keepControlsHint')"
        :model-value="controlsPinned"
        @update:model-value="setControlsPinned"
      />
    </div>

    <PageFooterEditor v-else :layout="pageFooter" :context="footerContext" @update="updatePageFooter" />
  </div>
</template>
