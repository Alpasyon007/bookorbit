<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { STORY_GUIDE_TIE_TYPES, type PutStoryGuideFixRequest } from '@bookorbit/types'

import StoryGuideReaderDialog from './StoryGuideReaderDialog.vue'
import { hideTieFix, retypeTieFix } from '../lib/story-guide-fix-requests'
import { tieTypeLabel } from '../lib/story-guide-fix-labels'
import type { RevealedEntry, RevealedTie } from '../lib/story-guide-reveal'

const FIELD_CLASS =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring'

const props = withDefaults(
  defineProps<{
    open: boolean
    tie: RevealedTie
    a: RevealedEntry
    b: RevealedEntry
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
const ids = { action: useId(), type: useId() }

const action = ref<'retype' | 'hide'>('retype')
const type = ref(props.tie.type)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    action.value = 'retype'
    type.value = props.tie.type
  },
  { immediate: true },
)

const reads = computed(() =>
  t('bookorbitpp.storyGuideReader.fix.reads', { a: props.a.name, label: typeLabel(props.tie.type, props.tie.label), b: props.b.name }),
)

const request = computed<PutStoryGuideFixRequest | null>(() => {
  if (action.value === 'hide') return hideTieFix(props.tie, props.a, props.b)
  return type.value !== props.tie.type ? retypeTieFix(props.tie, type.value, props.a, props.b) : null
})

function typeLabel(value: string, fallback: string): string {
  return tieTypeLabel(t, value, fallback)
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
    :title="t('bookorbitpp.storyGuideReader.fix.tieTitle')"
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
    <p class="rounded-md bg-muted px-3 py-2 text-sm text-foreground">{{ reads }}</p>

    <div class="space-y-1.5">
      <label :for="ids.action" class="block text-sm font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.fix.action') }}</label>
      <select :id="ids.action" v-model="action" :class="FIELD_CLASS">
        <option value="retype">{{ t('bookorbitpp.storyGuideReader.fix.tieRetype') }}</option>
        <option value="hide">{{ t('bookorbitpp.storyGuideReader.fix.tieHide') }}</option>
      </select>
    </div>

    <div v-if="action === 'retype'" class="space-y-1.5">
      <label :for="ids.type" class="block text-sm font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.fix.tieType') }}</label>
      <select :id="ids.type" v-model="type" :class="FIELD_CLASS">
        <option v-for="option in STORY_GUIDE_TIE_TYPES" :key="option.type" :value="option.type">
          {{ t('bookorbitpp.storyGuideReader.fix.reads', { a: props.a.name, label: typeLabel(option.type, option.label), b: props.b.name }) }}
        </option>
      </select>
    </div>
  </StoryGuideReaderDialog>
</template>
