<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Loader2, Search, Waypoints, X } from '@lucide/vue'
import type { PutStoryGuideFixRequest, StoryGuideFix } from '@bookorbit/types'

import { Button } from '@/components/ui/button'
import { SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { formatPercent } from '@/i18n/formatters'
import { errorMessage } from '@/lib/api-json'
import ConstellationView from '../../constellation/components/ConstellationView.vue'
import StoryGuideEditDialog from './StoryGuideEditDialog.vue'
import StoryGuideEntryDetail from './StoryGuideEntryDetail.vue'
import StoryGuideEntryList from './StoryGuideEntryList.vue'
import StoryGuideEntryRow from './StoryGuideEntryRow.vue'
import StoryGuideFixDialog from './StoryGuideFixDialog.vue'
import StoryGuideSummaryList from './StoryGuideSummaryList.vue'
import StoryGuideTieFixDialog from './StoryGuideTieFixDialog.vue'
import StoryGuideTieList from './StoryGuideTieList.vue'
import { StoryEditTooLargeError, type StoryEditChanges, type StoryGuideReader } from '../composables/useStoryGuideReader'
import { useStoryGuideReaderView, type StoryGuideSection } from '../composables/useStoryGuideReaderView'
import type { StoryGuideSort } from '../lib/story-guide-browse'
import type { RevealedTie } from '../lib/story-guide-reveal'
import type { StoryGuidePanelView } from '../lib/story-guide-panel-view'

/** `startView`: what the panel opens on; the reader moves between the two from there. */
const props = withDefaults(defineProps<{ reader: StoryGuideReader; startView?: StoryGuidePanelView }>(), { startView: 'guide' })
const emit = defineEmits<{ close: [] }>()

const PREFIX = 'bookorbitpp.storyGuideReader'
const SORTS: StoryGuideSort[] = ['name', 'appearance']

const { t } = useI18n()

const guide = computed(() => props.reader.guide.value)
const contentState = computed(() => props.reader.content.state.value)
const position = computed(() => props.reader.position.value)
const canFix = computed(() => props.reader.canFix.value)
const canEdit = computed(() => props.reader.edits.error.value === null)
const loadError = computed(() => props.reader.content.error.value ?? t(`${PREFIX}.states.error`))
const missingFormat = computed(() => props.reader.content.missingReason.value === 'format')
const orphans = computed(() => props.reader.fixes.orphans.value)
const fixesError = computed(() => props.reader.fixes.error.value)
const view = useStoryGuideReaderView(guide)
const { section, sections, counts, query, sort, showHidden, selected, isSearching, results, entries, hidden, tieGroups, story, selectedTies } = view

const scroller = ref<HTMLElement | null>(null)
const constellationOpen = ref(props.startView === 'constellation')
const guideSections = computed(() => props.reader.content.payload.value?.sections ?? [])
const editOpen = ref(false)
const fixOpen = ref(false)
const tieFix = ref<RevealedTie | null>(null)
const busy = ref(false)
const dialogError = ref<string | null>(null)
const undoing = ref<string | null>(null)

const subtitle = computed(() => (guide.value?.sectionTitle ? t(`${PREFIX}.upTo`, { title: guide.value.sectionTitle }) : t(`${PREFIX}.description`)))
const coverage = computed(() => {
  const value = guide.value?.coverage
  return typeof value === 'number' && value > 0 && value < 1 ? t(`${PREFIX}.coverage`, { percent: formatPercent(value) }) : null
})
const isEmpty = computed(() => {
  const value = guide.value
  return !!value && !value.entries.length && !value.hidden.length && !value.ties.length && !value.summaries.length
})
const isEntryTab = computed(() => section.value !== 'ties' && section.value !== 'story')
const selectedHidden = computed(() => !!selected.value && !!guide.value?.hidden.some((entry) => entry.key === selected.value?.key))
const selectedEdits = computed(() => (selected.value ? props.reader.editsOf(selected.value) : {}))
const selectedFixes = computed(() => (selected.value ? props.reader.fixesOf(selected.value) : []))
const entryByKey = computed(() => guide.value?.entryByKey ?? new Map())
const allEntries = computed(() => guide.value?.entries ?? [])
const tieA = computed(() => (tieFix.value ? (entryByKey.value.get(tieFix.value.a) ?? null) : null))
const tieB = computed(() => (tieFix.value ? (entryByKey.value.get(tieFix.value.b) ?? null) : null))
const emptyTabText = computed(() => t(`${PREFIX}.states.emptyTab`))
const noStoryText = computed(() => t(`${PREFIX}.states.noStory`))
const tieFixOpen = computed(() => tieFix.value !== null)
const noResults = computed(() => !!results.value && !results.value.entries.length && !results.value.summaries.length)

watch(
  () => selected.value?.key,
  () => {
    scroller.value?.scrollTo?.({ top: 0 })
  },
)

function sectionLabel(value: StoryGuideSection): string {
  return t(`${PREFIX}.tabs.${value}`)
}

function selectSection(value: StoryGuideSection) {
  view.selectSection(value)
}

function selectSort(value: StoryGuideSort) {
  sort.value = value
}

function openEntry(key: string) {
  view.openEntry(key)
}

function handleBack() {
  view.back()
}

function handleClose() {
  emit('close')
}

function openConstellation() {
  constellationOpen.value = true
}

function closeConstellation() {
  constellationOpen.value = false
}

function handleConstellationEntry(key: string) {
  view.clearSearch()
  view.openEntry(key)
  constellationOpen.value = false
}

function handleClearSearch() {
  view.clearSearch()
}

function handleRetry() {
  void props.reader.content.reload()
}

function setShowHidden(value: boolean) {
  showHidden.value = value
}

function openEdit() {
  dialogError.value = null
  editOpen.value = true
}

function openFix() {
  dialogError.value = null
  fixOpen.value = true
}

function openTieFix(tie: RevealedTie) {
  dialogError.value = null
  tieFix.value = tie
}

function setEditOpen(open: boolean) {
  editOpen.value = open
}

function setFixOpen(open: boolean) {
  fixOpen.value = open
}

function setTieFixOpen(open: boolean) {
  if (!open) tieFix.value = null
}

async function saveEdits(changes: StoryEditChanges): Promise<boolean> {
  const entry = selected.value
  if (!entry) return false
  busy.value = true
  dialogError.value = null
  try {
    await props.reader.saveEdits(entry, changes)
    return true
  } catch (reason) {
    dialogError.value = reason instanceof StoryEditTooLargeError ? t(`${PREFIX}.edit.tooLarge`) : errorMessage(reason, `${PREFIX}.failed.edit`)
    return false
  } finally {
    busy.value = false
  }
}

async function handleEditSave(changes: StoryEditChanges) {
  if (!(await saveEdits(changes))) return
  editOpen.value = false
  toast.success(t(`${PREFIX}.edit.saved`))
}

async function handleUnhide() {
  if (!(await saveEdits({ hidden: false }))) toast.error(dialogError.value ?? t(`${PREFIX}.failed.edit`))
}

async function submitFix(request: PutStoryGuideFixRequest): Promise<boolean> {
  busy.value = true
  dialogError.value = null
  try {
    await props.reader.submitFix(request)
    toast.success(t(`${PREFIX}.fix.saved`))
    return true
  } catch (reason) {
    dialogError.value = errorMessage(reason, `${PREFIX}.failed.fix`)
    return false
  } finally {
    busy.value = false
  }
}

async function handleFixSubmit(request: PutStoryGuideFixRequest) {
  if (await submitFix(request)) fixOpen.value = false
}

async function handleTieFixSubmit(request: PutStoryGuideFixRequest) {
  if (await submitFix(request)) tieFix.value = null
}

async function handleUndoFix(fix: StoryGuideFix) {
  undoing.value = fix.id
  try {
    await props.reader.undoFix(fix)
    toast.success(t(`${PREFIX}.fix.undone`))
  } catch (reason) {
    toast.error(errorMessage(reason, `${PREFIX}.failed.undo`))
  } finally {
    undoing.value = null
  }
}
</script>

<template>
  <ConstellationView
    v-if="constellationOpen && guide"
    :guide="guide"
    :sections="guideSections"
    @back="closeConstellation"
    @close="handleClose"
    @open="handleConstellationEntry"
  />
  <div v-else class="flex min-h-0 flex-1 flex-col">
    <header class="shrink-0 space-y-3 border-b border-border px-4 pb-3 pt-2">
      <div class="flex items-start gap-2">
        <div class="min-w-0 flex-1">
          <SheetTitle class="text-base font-semibold text-foreground">{{ t(`${PREFIX}.title`) }}</SheetTitle>
          <SheetDescription class="truncate text-xs text-muted-foreground">{{ subtitle }}</SheetDescription>
        </div>
        <button
          v-if="guide && guide.ties.length > 0"
          type="button"
          class="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-primary/10 px-3 text-xs font-medium text-primary hover:bg-primary/20"
          data-testid="story-guide-constellation"
          @click="openConstellation"
        >
          <Waypoints :size="14" aria-hidden="true" />
          {{ t('bookorbitpp.constellation.title') }}
        </button>
        <button
          type="button"
          class="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          :aria-label="t(`${PREFIX}.close`)"
          @click="handleClose"
        >
          <X :size="17" aria-hidden="true" />
        </button>
      </div>

      <template v-if="guide && !isEmpty">
        <div class="flex h-9 items-center gap-2 rounded-md border border-input bg-background px-3">
          <Search :size="14" class="shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            v-model="query"
            type="search"
            autocomplete="off"
            :aria-label="t(`${PREFIX}.searchLabel`)"
            :placeholder="t(`${PREFIX}.searchPlaceholder`)"
            class="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <button
            v-if="query"
            type="button"
            class="flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            :aria-label="t(`${PREFIX}.clearSearch`)"
            @click="handleClearSearch"
          >
            <X :size="14" aria-hidden="true" />
          </button>
        </div>

        <div
          v-if="!isSearching && !selected"
          role="tablist"
          :aria-label="t(`${PREFIX}.sections`)"
          class="-mx-1 flex gap-1 overflow-x-auto px-1 pb-0.5"
        >
          <button
            v-for="value in sections"
            :key="value"
            type="button"
            role="tab"
            :aria-selected="section === value"
            class="flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="section === value ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'"
            @click="selectSection(value)"
          >
            {{ sectionLabel(value) }}
            <span class="tabular-nums opacity-80">{{ counts[value] }}</span>
          </button>
        </div>
      </template>
    </header>

    <div ref="scroller" class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div
        v-if="contentState === 'idle' || contentState === 'loading'"
        class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-muted-foreground"
        role="status"
      >
        <Loader2 :size="16" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
        {{ t(`${PREFIX}.states.loading`) }}
      </div>

      <div v-else-if="contentState === 'error'" class="space-y-3 px-4 py-12 text-center">
        <p class="text-sm text-foreground">{{ loadError }}</p>
        <Button size="sm" variant="outline" @click="handleRetry">{{ t(`${PREFIX}.states.retry`) }}</Button>
      </div>

      <div v-else-if="contentState === 'missing'" class="space-y-2 px-4 py-12 text-center">
        <template v-if="missingFormat">
          <p class="text-sm text-foreground">{{ t(`${PREFIX}.states.format`) }}</p>
        </template>
        <template v-else>
          <p class="text-sm text-foreground">{{ t(`${PREFIX}.states.none`) }}</p>
          <p class="text-xs text-muted-foreground">{{ t(`${PREFIX}.states.noneHint`) }}</p>
        </template>
      </div>

      <p v-else-if="!position" class="px-4 py-12 text-center text-sm text-muted-foreground">{{ t(`${PREFIX}.states.noPosition`) }}</p>

      <p v-else-if="isEmpty" class="px-4 py-12 text-center text-sm text-muted-foreground">{{ t(`${PREFIX}.states.nothingYet`) }}</p>

      <StoryGuideEntryDetail
        v-else-if="selected"
        :entry="selected"
        :ties="selectedTies"
        :entry-by-key="entryByKey"
        :hidden="selectedHidden"
        :can-edit="canEdit"
        :can-fix="canFix"
        :fixes="selectedFixes"
        :orphans="orphans"
        :fixes-error="fixesError"
        :undoing="undoing"
        @back="handleBack"
        @select="openEntry"
        @edit="openEdit"
        @fix="openFix"
        @fix-tie="openTieFix"
        @undo-fix="handleUndoFix"
        @unhide="handleUnhide"
      />

      <div v-else-if="isSearching && results">
        <p v-if="noResults" class="px-4 py-12 text-center text-sm text-muted-foreground">{{ t(`${PREFIX}.states.noResults`, { query }) }}</p>
        <section v-if="results.entries.length">
          <h3 class="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{{ t(`${PREFIX}.search.entries`) }}</h3>
          <ul class="divide-y divide-border">
            <li v-for="entry in results.entries" :key="entry.key">
              <StoryGuideEntryRow :entry="entry" @select="openEntry" />
            </li>
          </ul>
        </section>
        <section v-if="results.summaries.length">
          <h3 class="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{{ t(`${PREFIX}.search.story`) }}</h3>
          <StoryGuideSummaryList :summaries="results.summaries" :empty-text="noStoryText" />
        </section>
      </div>

      <template v-else>
        <div v-if="isEntryTab" class="flex items-center justify-end gap-1 px-4 pt-2" role="group" :aria-label="t(`${PREFIX}.sort.label`)">
          <button
            v-for="value in SORTS"
            :key="value"
            type="button"
            :aria-pressed="sort === value"
            class="rounded-md px-2 py-1 text-xs font-medium transition-colors"
            :class="sort === value ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'"
            @click="selectSort(value)"
          >
            {{ t(`${PREFIX}.sort.${value}`) }}
          </button>
        </div>
        <StoryGuideEntryList
          v-if="isEntryTab"
          :entries="entries"
          :hidden="hidden"
          :show-hidden="showHidden"
          :empty-text="emptyTabText"
          :list-key="`${section}:${sort}`"
          @select="openEntry"
          @update:show-hidden="setShowHidden"
        />
        <StoryGuideTieList
          v-else-if="section === 'ties'"
          :groups="tieGroups"
          :entry-by-key="entryByKey"
          :can-fix="canFix"
          @select="openEntry"
          @fix="openTieFix"
        />
        <StoryGuideSummaryList v-else :summaries="story" :empty-text="noStoryText" />
      </template>
    </div>

    <footer v-if="guide" class="shrink-0 border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
      {{ t(`${PREFIX}.spoilerNote`) }}
      <template v-if="coverage">{{ ' ' }}{{ coverage }}</template>
    </footer>

    <StoryGuideEditDialog
      v-if="selected"
      :open="editOpen"
      :entry="selected"
      :edits="selectedEdits"
      :busy="busy"
      :error="dialogError"
      @update:open="setEditOpen"
      @save="handleEditSave"
    />
    <StoryGuideFixDialog
      v-if="selected && canFix"
      :open="fixOpen"
      :entry="selected"
      :entries="allEntries"
      :position="position"
      :busy="busy"
      :error="dialogError"
      @update:open="setFixOpen"
      @submit="handleFixSubmit"
    />
    <StoryGuideTieFixDialog
      v-if="tieFix && tieA && tieB && canFix"
      :open="tieFixOpen"
      :tie="tieFix"
      :a="tieA"
      :b="tieB"
      :busy="busy"
      :error="dialogError"
      @update:open="setTieFixOpen"
      @submit="handleTieFixSubmit"
    />
  </div>
</template>
