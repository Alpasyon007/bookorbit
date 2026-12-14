<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { STORY_GUIDE_FIX_TABS, type StoryEdit } from '@bookorbit/types'

import StoryGuideReaderDialog from './StoryGuideReaderDialog.vue'
import { STORY_EDIT_NAME_MAX_LENGTH, STORY_EDIT_NOTE_MAX_LENGTH, type StoryEditKind } from '../lib/story-guide-edits'
import type { RevealedEntry, StoryGuideTab } from '../lib/story-guide-reveal'
import type { StoryEditChanges } from '../composables/useStoryGuideReader'

const props = withDefaults(
  defineProps<{
    open: boolean
    entry: RevealedEntry
    edits: Partial<Record<StoryEditKind, StoryEdit>>
    busy?: boolean
    error?: string | null
  }>(),
  { busy: false, error: null },
)

const emit = defineEmits<{
  'update:open': [open: boolean]
  save: [changes: StoryEditChanges]
}>()

const { t } = useI18n()
const ids = { name: useId(), list: useId(), note: useId(), hide: useId() }

const name = ref('')
const tab = ref<StoryGuideTab | ''>('')
const note = ref('')
const hidden = ref(false)

function heldText(kind: StoryEditKind, field: string): string {
  const value = props.edits[kind]?.data[field]
  return typeof value === 'string' ? value : ''
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    name.value = heldText('rename', 'name')
    const heldTab = heldText('kind', 'kind')
    tab.value = (STORY_GUIDE_FIX_TABS as readonly string[]).includes(heldTab) ? (heldTab as StoryGuideTab) : ''
    note.value = heldText('note', 'text')
    hidden.value = !!props.edits.hide
  },
  { immediate: true },
)

const nameTooLong = computed(() => name.value.trim().length > STORY_EDIT_NAME_MAX_LENGTH)
const noteTooLong = computed(() => note.value.trim().length > STORY_EDIT_NOTE_MAX_LENGTH)

function handleOpen(open: boolean) {
  emit('update:open', open)
}

function handleSubmit() {
  if (nameTooLong.value || noteTooLong.value) return
  emit('save', { name: name.value, tab: tab.value || null, note: note.value, hidden: hidden.value })
}
</script>

<template>
  <StoryGuideReaderDialog
    :open="props.open"
    :title="t('bookorbitpp.storyGuideReader.edit.title')"
    :description="t('bookorbitpp.storyGuideReader.edit.description')"
    :submit-label="t('bookorbitpp.storyGuideReader.edit.save')"
    :cancel-label="t('bookorbitpp.storyGuideReader.edit.cancel')"
    :busy="props.busy"
    :submit-disabled="nameTooLong || noteTooLong"
    :error="props.error"
    @update:open="handleOpen"
    @submit="handleSubmit"
  >
    <div class="space-y-1.5">
      <label :for="ids.name" class="block text-sm font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.edit.name') }}</label>
      <input
        :id="ids.name"
        v-model="name"
        type="text"
        autocomplete="off"
        :placeholder="t('bookorbitpp.storyGuideReader.edit.namePlaceholder')"
        :aria-invalid="nameTooLong"
        class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <p v-if="nameTooLong" class="text-xs text-destructive">
        {{ t('bookorbitpp.storyGuideReader.edit.tooLong', { max: STORY_EDIT_NAME_MAX_LENGTH }) }}
      </p>
    </div>

    <div class="space-y-1.5">
      <label :for="ids.list" class="block text-sm font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.edit.list') }}</label>
      <select
        :id="ids.list"
        v-model="tab"
        class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="">{{ t('bookorbitpp.storyGuideReader.edit.listDefault') }}</option>
        <option v-for="option in STORY_GUIDE_FIX_TABS" :key="option" :value="option">{{ t(`bookorbitpp.storyGuideReader.tabs.${option}`) }}</option>
      </select>
    </div>

    <div class="space-y-1.5">
      <label :for="ids.note" class="block text-sm font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.edit.note') }}</label>
      <textarea
        :id="ids.note"
        v-model="note"
        rows="4"
        :placeholder="t('bookorbitpp.storyGuideReader.edit.notePlaceholder')"
        :aria-invalid="noteTooLong"
        class="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <p v-if="noteTooLong" class="text-xs text-destructive">
        {{ t('bookorbitpp.storyGuideReader.edit.tooLong', { max: STORY_EDIT_NOTE_MAX_LENGTH }) }}
      </p>
    </div>

    <label :for="ids.hide" class="flex items-center gap-2 text-sm text-foreground">
      <input :id="ids.hide" v-model="hidden" type="checkbox" class="size-4 rounded border-input accent-primary" />
      {{ t('bookorbitpp.storyGuideReader.edit.hide') }}
    </label>
  </StoryGuideReaderDialog>
</template>
