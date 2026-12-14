<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  STORY_GUIDE_ENTITY_KINDS,
  STORY_GUIDE_FIX_TABS,
  STORY_GUIDE_FIX_TEXT_MAX_LENGTH,
  STORY_GUIDE_TIE_TYPES,
  type PutStoryGuideFixRequest,
  type StoryGuideEntityKind,
} from '@bookorbit/types'

import StoryGuideEntryPicker from './StoryGuideEntryPicker.vue'
import StoryGuideReaderDialog from './StoryGuideReaderDialog.vue'
import {
  addLineFix,
  addTieFix,
  fixFrom,
  guideKindFix,
  hideEntryFix,
  hideLineFix,
  mergeFix,
  renameFix,
  replaceLineFix,
  splitFix,
  tabFix,
  type FixShowFrom,
} from '../lib/story-guide-fix-requests'
import { tieTypeLabel } from '../lib/story-guide-fix-labels'
import type { StoryGuideReaderPosition } from '../lib/story-guide-position'
import type { RevealedEntry, StoryGuideTab } from '../lib/story-guide-reveal'

const FIELD_CLASS =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring'

const TEXTAREA_CLASS =
  'w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring'

type FixAction = 'rename' | 'kind' | 'guideKind' | 'line' | 'addLine' | 'lineHide' | 'merge' | 'split' | 'hide' | 'tieAdd'

const props = withDefaults(
  defineProps<{
    open: boolean
    entry: RevealedEntry
    /** Every entry the reader has met, for merges and new relationships. */
    entries: readonly RevealedEntry[]
    position: StoryGuideReaderPosition | null
    busy?: boolean
    error?: string | null
  }>(),
  { busy: false, error: null },
)

const emit = defineEmits<{
  'update:open': [open: boolean]
  submit: [request: PutStoryGuideFixRequest]
}>()

const { t } = useI18n()
const ids = { action: useId(), text: useId(), list: useId(), kind: useId(), split: useId(), type: useId() }

const action = ref<FixAction>('rename')
const text = ref('')
const tab = ref<StoryGuideTab>('person')
const kind = ref<StoryGuideEntityKind>('character')
const splitName = ref('')
const tieType = ref<string>(STORY_GUIDE_TIE_TYPES[0].type)
const other = ref<string | null>(null)
const showFrom = ref<FixShowFrom>('here')

const hasOthers = computed(() => props.entries.some((entry) => entry.key !== props.entry.key))
const splittable = computed(() => [...props.entry.aliases, ...props.entry.merged.map((merged) => merged.name)])

const actions = computed<FixAction[]>(() => {
  const list: FixAction[] = ['rename', 'kind', 'guideKind']
  if (props.entry.line) list.push('line')
  if (props.position) list.push('addLine')
  if (props.entry.line) list.push('lineHide')
  if (hasOthers.value) list.push('merge')
  if (splittable.value.length) list.push('split')
  list.push('hide')
  if (hasOthers.value) list.push('tieAdd')
  return list
})

const usesText = computed(() => action.value === 'rename' || action.value === 'line' || action.value === 'addLine')
const usesShowFrom = computed(() => !!props.position && (action.value === 'rename' || action.value === 'merge' || action.value === 'tieAdd'))
const usesOther = computed(() => action.value === 'merge' || action.value === 'tieAdd')
const textTooLong = computed(() => text.value.trim().length > STORY_GUIDE_FIX_TEXT_MAX_LENGTH)
const otherEntry = computed(() => props.entries.find((entry) => entry.key === other.value) ?? null)

function resetFields() {
  text.value = action.value === 'line' ? (props.entry.line?.text ?? '') : action.value === 'rename' ? props.entry.name : ''
  other.value = null
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    action.value = 'rename'
    tab.value = props.entry.tab
    kind.value = (STORY_GUIDE_ENTITY_KINDS as readonly string[]).includes(props.entry.kind) ? (props.entry.kind as StoryGuideEntityKind) : 'idea'
    splitName.value = splittable.value[0] ?? ''
    tieType.value = STORY_GUIDE_TIE_TYPES[0].type
    showFrom.value = 'here'
    resetFields()
  },
  { immediate: true },
)

watch(action, resetFields)

const request = computed<PutStoryGuideFixRequest | null>(() => {
  const entry = props.entry
  const value = text.value.trim()
  const from = fixFrom(props.position, showFrom.value)
  switch (action.value) {
    case 'rename':
      return value && !textTooLong.value && value !== entry.name ? renameFix(entry, value, from) : null
    case 'kind':
      return tab.value !== entry.tab ? tabFix(entry, tab.value) : null
    case 'guideKind':
      return kind.value !== entry.kind ? guideKindFix(entry, kind.value) : null
    case 'line':
      return value && !textTooLong.value && value !== entry.line?.text ? replaceLineFix(entry, value) : null
    case 'addLine': {
      const here = fixFrom(props.position, 'here')
      return value && !textTooLong.value && here ? addLineFix(entry, value, here) : null
    }
    case 'lineHide':
      return hideLineFix(entry)
    case 'merge':
      return otherEntry.value ? mergeFix(entry, otherEntry.value, from) : null
    case 'split':
      return splitName.value ? splitFix(entry, splitName.value) : null
    case 'hide':
      return hideEntryFix(entry)
    case 'tieAdd':
      return otherEntry.value ? addTieFix(entry, tieType.value, otherEntry.value, from) : null
  }
  return null
})

function typeLabel(type: string, fallback: string): string {
  return tieTypeLabel(t, type, fallback)
}

function handleOpen(open: boolean) {
  emit('update:open', open)
}

function handleSubmit() {
  if (request.value) emit('submit', request.value)
}
</script>

<template>
  <StoryGuideReaderDialog
    :open="props.open"
    :title="t('bookorbitpp.storyGuideReader.fix.title')"
    :description="t('bookorbitpp.storyGuideReader.fix.description')"
    :submit-label="t('bookorbitpp.storyGuideReader.fix.submit')"
    :cancel-label="t('bookorbitpp.storyGuideReader.fix.cancel')"
    :busy="props.busy"
    :submit-disabled="!request"
    :error="props.error"
    :destructive="action === 'hide'"
    @update:open="handleOpen"
    @submit="handleSubmit"
  >
    <div class="space-y-1.5">
      <label :for="ids.action" class="block text-sm font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.fix.action') }}</label>
      <select :id="ids.action" v-model="action" :class="FIELD_CLASS">
        <option v-for="option in actions" :key="option" :value="option">{{ t(`bookorbitpp.storyGuideReader.fix.actions.${option}`) }}</option>
      </select>
    </div>

    <p v-if="(action === 'line' || action === 'lineHide') && props.entry.line" class="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
      {{ t('bookorbitpp.storyGuideReader.fix.currentText', { text: props.entry.line.text }) }}
    </p>

    <div v-if="usesText" class="space-y-1.5">
      <label :for="ids.text" class="block text-sm font-medium text-foreground">
        {{ action === 'rename' ? t('bookorbitpp.storyGuideReader.fix.name') : t('bookorbitpp.storyGuideReader.fix.text') }}
      </label>
      <input
        v-if="action === 'rename'"
        :id="ids.text"
        v-model="text"
        type="text"
        autocomplete="off"
        :aria-invalid="textTooLong"
        :class="FIELD_CLASS"
      />
      <textarea v-else :id="ids.text" v-model="text" rows="3" :aria-invalid="textTooLong" :class="TEXTAREA_CLASS" />
      <p v-if="textTooLong" class="text-xs text-destructive">
        {{ t('bookorbitpp.storyGuideReader.fix.tooLong', { max: STORY_GUIDE_FIX_TEXT_MAX_LENGTH }) }}
      </p>
    </div>

    <div v-if="action === 'kind'" class="space-y-1.5">
      <label :for="ids.list" class="block text-sm font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.fix.list') }}</label>
      <select :id="ids.list" v-model="tab" :class="FIELD_CLASS">
        <option v-for="option in STORY_GUIDE_FIX_TABS" :key="option" :value="option">{{ t(`bookorbitpp.storyGuideReader.tabs.${option}`) }}</option>
      </select>
    </div>

    <div v-if="action === 'guideKind'" class="space-y-1.5">
      <label :for="ids.kind" class="block text-sm font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.fix.kind') }}</label>
      <select :id="ids.kind" v-model="kind" :class="FIELD_CLASS">
        <option v-for="option in STORY_GUIDE_ENTITY_KINDS" :key="option" :value="option">
          {{ t(`bookorbitpp.storyGuideReader.kinds.${option}`) }}
        </option>
      </select>
    </div>

    <div v-if="action === 'split'" class="space-y-1.5">
      <label :for="ids.split" class="block text-sm font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.fix.splitName') }}</label>
      <select :id="ids.split" v-model="splitName" :class="FIELD_CLASS">
        <option v-for="option in splittable" :key="option" :value="option">{{ option }}</option>
      </select>
    </div>

    <div v-if="action === 'tieAdd'" class="space-y-1.5">
      <label :for="ids.type" class="block text-sm font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.fix.tieType') }}</label>
      <select :id="ids.type" v-model="tieType" :class="FIELD_CLASS">
        <option v-for="option in STORY_GUIDE_TIE_TYPES" :key="option.type" :value="option.type">
          {{ t('bookorbitpp.storyGuideReader.fix.reads', { a: props.entry.name, label: typeLabel(option.type, option.label), b: '…' }) }}
        </option>
      </select>
    </div>

    <StoryGuideEntryPicker
      v-if="usesOther"
      v-model="other"
      :entries="props.entries"
      :exclude="props.entry.key"
      :label="action === 'merge' ? t('bookorbitpp.storyGuideReader.fix.into') : t('bookorbitpp.storyGuideReader.fix.other')"
    />

    <fieldset v-if="usesShowFrom" class="space-y-1.5">
      <legend class="text-sm font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.fix.showFrom') }}</legend>
      <label class="flex items-center gap-2 text-sm text-foreground">
        <input v-model="showFrom" type="radio" value="here" class="accent-primary" />
        {{ t('bookorbitpp.storyGuideReader.fix.showFromHere') }}
      </label>
      <label class="flex items-center gap-2 text-sm text-foreground">
        <input v-model="showFrom" type="radio" value="start" class="accent-primary" />
        {{ t('bookorbitpp.storyGuideReader.fix.showFromStart') }}
      </label>
    </fieldset>

    <p v-if="action === 'hide'" class="text-sm text-destructive">{{ t('bookorbitpp.storyGuideReader.fix.hideWarning') }}</p>
  </StoryGuideReaderDialog>
</template>
