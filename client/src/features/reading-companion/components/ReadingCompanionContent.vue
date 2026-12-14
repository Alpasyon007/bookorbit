<script setup lang="ts">
import { computed, ref, useSlots } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookOpenText, History, Map as MapIcon, MessagesSquare, ScrollText, Trash2, UserSearch, X } from '@lucide/vue'

import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import ReaderSegmentedControl, { type ReaderSegmentedOption } from '@/features/reader/shared/components/ReaderSegmentedControl.vue'

import type { ReadingCompanion } from '../composables/useReadingCompanion'
import type { CompanionEntry, CompanionMode } from '../lib/history-store'
import CompanionAskForm from './CompanionAskForm.vue'
import CompanionChapterNotes from './CompanionChapterNotes.vue'
import CompanionEntryCard from './CompanionEntryCard.vue'
import CompanionStatusNotice from './CompanionStatusNotice.vue'

type PanelTab = 'companion' | 'story-guide'

const props = defineProps<{
  companion: ReadingCompanion
  /** The side sheet has its own close button; the bottom sheet closes by dragging or tapping outside. */
  showClose?: boolean
}>()

const emit = defineEmits<{ close: [] }>()

defineSlots<{
  /** A second panel shown under its own tab, such as the story guide. */
  'story-guide'?: () => unknown
}>()

const slots = useSlots()
const { t } = useI18n()

const tab = ref<PanelTab>('companion')
const confirmClear = ref(false)

const mode = computed(() => props.companion.mode.value)
const hasStoryGuide = computed(() => Boolean(slots['story-guide']))
const modeEntries = computed(() => props.companion.entriesFor(mode.value))
const hasHistory = computed(() => props.companion.entries.value.length > 0 || Object.keys(props.companion.notes.value).length > 0)
const quotaMessage = computed(() => {
  const code = props.companion.quotaCode.value
  return code ? t(`bookorbitpp.readingCompanion.errors.${code}`) : null
})

const modeOptions = computed<ReaderSegmentedOption[]>(() => [
  { value: 'recap', label: t('bookorbitpp.readingCompanion.modes.recap'), icon: ScrollText },
  { value: 'who', label: t('bookorbitpp.readingCompanion.modes.who'), icon: UserSearch },
  { value: 'ask', label: t('bookorbitpp.readingCompanion.modes.ask'), icon: BookOpenText },
])

const tabOptions = computed<ReaderSegmentedOption[]>(() => [
  { value: 'companion', label: t('bookorbitpp.readingCompanion.tabs.companion'), icon: MessagesSquare },
  { value: 'story-guide', label: t('bookorbitpp.readingCompanion.tabs.storyGuide'), icon: MapIcon },
])

function handleTab(value: string) {
  tab.value = value as PanelTab
}

function handleMode(value: string) {
  props.companion.setMode(value as CompanionMode)
}

function handleRecapStop() {
  void props.companion.recapStop()
}

function handleWhoDraft(value: string) {
  props.companion.setDraft('who', value)
}

function handleAskDraft(value: string) {
  props.companion.setDraft('ask', value)
}

function handleWho(term: string) {
  void props.companion.askWho(term)
}

function handleAsk(term: string) {
  void props.companion.askChapter(term)
}

function handleCancel() {
  props.companion.cancel()
}

function handleCareful(id: string) {
  void props.companion.askCarefully(id)
}

function handleRetry(entry: CompanionEntry) {
  if (entry.mode === 'recap') void props.companion.recapStop()
  else if (entry.mode === 'who') void props.companion.askWho(entry.term ?? '')
  else void props.companion.askChapter(entry.term ?? '')
}

function handleRetryInfo() {
  void props.companion.refreshInfo()
}

function handleClearRequest() {
  confirmClear.value = true
}

function handleClearConfirm() {
  props.companion.clearHistory()
  confirmClear.value = false
}

function handleClearCancel() {
  confirmClear.value = false
}

function handleClose() {
  emit('close')
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2.5">
      <MessagesSquare :size="16" class="shrink-0 text-primary" />
      <h2 class="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{{ t('bookorbitpp.readingCompanion.title') }}</h2>
      <button
        v-if="hasHistory && tab === 'companion'"
        type="button"
        class="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        :aria-label="t('bookorbitpp.readingCompanion.history.clear')"
        :title="t('bookorbitpp.readingCompanion.history.clear')"
        @click="handleClearRequest"
      >
        <Trash2 :size="15" />
      </button>
      <button
        v-if="showClose"
        type="button"
        class="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        :aria-label="t('bookorbitpp.readingCompanion.close')"
        :title="t('bookorbitpp.readingCompanion.close')"
        @click="handleClose"
      >
        <X :size="16" />
      </button>
    </div>

    <div v-if="hasStoryGuide" class="shrink-0 px-3 pt-3">
      <ReaderSegmentedControl
        :options="tabOptions"
        :model-value="tab"
        :aria-label="t('bookorbitpp.readingCompanion.tabs.label')"
        @update:model-value="handleTab"
      />
    </div>

    <div v-if="hasStoryGuide && tab === 'story-guide'" class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
      <slot name="story-guide" />
    </div>

    <template v-else>
      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
        <CompanionStatusNotice
          v-if="!companion.ready.value"
          :loading="companion.infoLoading.value"
          :failed="companion.infoFailed.value"
          :supported="companion.info.value?.supported === true"
          :can-manage-ai="companion.canManageAi.value"
          @retry="handleRetryInfo"
        />

        <div v-else class="flex flex-col gap-3">
          <ReaderSegmentedControl
            :options="modeOptions"
            :model-value="mode"
            :aria-label="t('bookorbitpp.readingCompanion.modes.label')"
            @update:model-value="handleMode"
          />

          <p v-if="quotaMessage" role="status" class="rounded-md border border-border bg-muted/60 px-3 py-2 text-xs leading-relaxed text-foreground">
            {{ quotaMessage }}
          </p>

          <section v-if="mode === 'recap'" class="flex flex-col gap-2">
            <div>
              <h3 class="text-sm font-medium text-foreground">{{ t('bookorbitpp.readingCompanion.recap.stopTitle') }}</h3>
              <p class="text-xs leading-relaxed text-muted-foreground">{{ t('bookorbitpp.readingCompanion.recap.stopHint') }}</p>
            </div>
            <Button size="sm" variant="secondary" class="self-start" :disabled="companion.asking.value" @click="handleRecapStop">
              <History />
              {{ t('bookorbitpp.readingCompanion.recap.stopAction') }}
            </Button>
          </section>

          <CompanionAskForm
            v-else-if="mode === 'who'"
            :model-value="companion.whoDraft.value"
            :label="t('bookorbitpp.readingCompanion.who.label')"
            :placeholder="t('bookorbitpp.readingCompanion.who.placeholder')"
            :hint="t('bookorbitpp.readingCompanion.who.hint')"
            :submit-label="t('bookorbitpp.readingCompanion.who.submit')"
            :disabled="companion.asking.value"
            @update:model-value="handleWhoDraft"
            @submit="handleWho"
          />

          <CompanionAskForm
            v-else
            :model-value="companion.askDraft.value"
            :label="t('bookorbitpp.readingCompanion.ask.label')"
            :placeholder="t('bookorbitpp.readingCompanion.ask.placeholder')"
            :hint="t('bookorbitpp.readingCompanion.ask.hint')"
            :submit-label="t('bookorbitpp.readingCompanion.ask.submit')"
            :disabled="companion.asking.value"
            @update:model-value="handleAskDraft"
            @submit="handleAsk"
          />

          <div v-if="modeEntries.length > 0" class="flex flex-col gap-2">
            <CompanionEntryCard
              v-for="entry in modeEntries"
              :key="entry.id"
              :entry="entry"
              :can-ask-carefully="companion.canAskCarefully.value"
              :busy="companion.asking.value"
              @cancel="handleCancel"
              @careful="handleCareful"
              @retry="handleRetry"
            />
          </div>
          <p v-else-if="mode !== 'recap'" class="text-xs text-muted-foreground">{{ t('bookorbitpp.readingCompanion.history.empty') }}</p>

          <CompanionChapterNotes v-if="mode === 'recap'" :companion="companion" />
        </div>
      </div>

      <footer class="shrink-0 border-t border-border px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
        <p>{{ t('bookorbitpp.readingCompanion.spoilerNote') }}</p>
        <p>{{ t('bookorbitpp.readingCompanion.aiNote') }}</p>
      </footer>
    </template>

    <ConfirmDialog
      :open="confirmClear"
      :title="t('bookorbitpp.readingCompanion.history.clear')"
      :description="t('bookorbitpp.readingCompanion.history.clearConfirm')"
      :confirm-label="t('bookorbitpp.readingCompanion.history.clear')"
      @confirm="handleClearConfirm"
      @cancel="handleClearCancel"
    />
  </div>
</template>
