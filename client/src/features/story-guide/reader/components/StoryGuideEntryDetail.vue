<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, BadgeCheck, PencilLine, Undo2, Wrench } from '@lucide/vue'
import { STORY_GUIDE_ENTITY_KINDS, type StoryGuideFix } from '@bookorbit/types'

import { Button } from '@/components/ui/button'
import StoryGuideTieRow from './StoryGuideTieRow.vue'
import { isKnownFixKind } from '../../composables/useStoryGuideFixes'
import { describeFix } from '../lib/story-guide-fix-labels'
import type { RevealedEntry, RevealedTie } from '../lib/story-guide-reveal'

const props = defineProps<{
  entry: RevealedEntry
  ties: readonly RevealedTie[]
  entryByKey: ReadonlyMap<string, RevealedEntry>
  /** The reader hid it from their guide. */
  hidden: boolean
  canEdit: boolean
  canFix: boolean
  fixes: readonly StoryGuideFix[]
  orphans: ReadonlySet<string>
  fixesError: string | null
  undoing: string | null
}>()

const emit = defineEmits<{
  back: []
  select: [key: string]
  edit: []
  fix: []
  fixTie: [tie: RevealedTie]
  undoFix: [fix: StoryGuideFix]
  unhide: []
}>()

const { t } = useI18n()

const kindLabel = computed(() => {
  const known = (STORY_GUIDE_ENTITY_KINDS as readonly string[]).includes(props.entry.kind)
  return t(`bookorbitpp.storyGuideReader.kinds.${known ? props.entry.kind : 'unknown'}`)
})
const aliases = computed(() => props.entry.aliases.join(', '))
const mergedNames = computed(() => props.entry.merged.map((merged) => merged.name).join(', '))
const profile = computed(() => (props.entry.profile && props.entry.profile.text !== props.entry.line?.text ? props.entry.profile : null))

function fixText(fix: StoryGuideFix): string {
  return describeFix(t, fix)
}

function canUndo(fix: StoryGuideFix): boolean {
  return isKnownFixKind(fix.kind)
}

function handleBack() {
  emit('back')
}

function handleSelect(key: string) {
  emit('select', key)
}

function handleEdit() {
  emit('edit')
}

function handleFix() {
  emit('fix')
}

function handleFixTie(tie: RevealedTie) {
  emit('fixTie', tie)
}

function handleUndo(fix: StoryGuideFix) {
  emit('undoFix', fix)
}

function handleUnhide() {
  emit('unhide')
}
</script>

<template>
  <article class="pb-4">
    <div class="flex items-center gap-1 px-2 pt-2">
      <button
        type="button"
        class="flex items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        @click="handleBack"
      >
        <ArrowLeft :size="15" aria-hidden="true" />
        {{ t('bookorbitpp.storyGuideReader.back') }}
      </button>
    </div>

    <header class="px-4 pt-2">
      <div class="flex items-start gap-2">
        <h3 class="min-w-0 flex-1 text-lg font-semibold leading-snug text-foreground">{{ props.entry.name }}</h3>
        <span class="mt-1 shrink-0 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{{ kindLabel }}</span>
      </div>
      <p v-if="props.entry.edited || props.entry.fixed" class="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span v-if="props.entry.edited" class="flex items-center gap-1"
          ><PencilLine :size="12" aria-hidden="true" />{{ t('bookorbitpp.storyGuideReader.list.edited') }}</span
        >
        <span v-if="props.entry.fixed" class="flex items-center gap-1"
          ><BadgeCheck :size="12" aria-hidden="true" />{{ t('bookorbitpp.storyGuideReader.list.corrected') }}</span
        >
      </p>
      <p v-if="props.entry.aliases.length" class="mt-2 text-sm text-muted-foreground">
        <span class="font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.detail.alsoKnownAs') }}:</span>
        {{ aliases }}
      </p>
      <p v-if="props.entry.merged.length" class="mt-1 text-sm text-muted-foreground">
        <span class="font-medium text-foreground">{{ t('bookorbitpp.storyGuideReader.detail.alsoAppearedAs') }}:</span>
        {{ mergedNames }}
      </p>
    </header>

    <div v-if="props.hidden" class="mx-4 mt-3 flex items-center justify-between gap-2 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
      <span>{{ t('bookorbitpp.storyGuideReader.detail.hiddenByYou') }}</span>
      <button type="button" class="shrink-0 font-medium text-primary hover:underline" @click="handleUnhide">
        {{ t('bookorbitpp.storyGuideReader.detail.unhide') }}
      </button>
    </div>

    <section class="px-4 pt-4">
      <h4 class="sr-only">{{ t('bookorbitpp.storyGuideReader.detail.about') }}</h4>
      <p v-if="props.entry.line" class="text-sm font-medium text-foreground">{{ props.entry.line.text }}</p>
      <p v-if="profile" class="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground">{{ profile.text }}</p>
      <p v-if="!props.entry.line && !profile" class="text-sm text-muted-foreground">{{ t('bookorbitpp.storyGuideReader.detail.noDescription') }}</p>
    </section>

    <section v-if="props.entry.note" class="mx-4 mt-4 rounded-md border border-border bg-muted/50 px-3 py-2">
      <h4 class="text-xs font-semibold text-muted-foreground">{{ t('bookorbitpp.storyGuideReader.detail.yourNote') }}</h4>
      <p class="mt-1 whitespace-pre-line text-sm text-foreground">{{ props.entry.note }}</p>
    </section>

    <div v-if="props.canEdit || props.canFix" class="flex flex-wrap gap-2 px-4 pt-4">
      <Button v-if="props.canEdit" size="sm" variant="outline" @click="handleEdit">
        <PencilLine aria-hidden="true" />
        {{ t('bookorbitpp.storyGuideReader.detail.editForMe') }}
      </Button>
      <Button v-if="props.canFix" size="sm" variant="outline" @click="handleFix">
        <Wrench aria-hidden="true" />
        {{ t('bookorbitpp.storyGuideReader.detail.fixForEveryone') }}
      </Button>
    </div>

    <section v-if="props.ties.length" class="pt-5">
      <h4 class="px-4 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {{ t('bookorbitpp.storyGuideReader.detail.relationships') }}
      </h4>
      <ul class="divide-y divide-border">
        <li v-for="tie in props.ties" :key="tie.key">
          <StoryGuideTieRow
            :tie="tie"
            :entry-by-key="props.entryByKey"
            :can-fix="props.canFix"
            :current="props.entry.key"
            @select="handleSelect"
            @fix="handleFixTie"
          />
        </li>
      </ul>
    </section>

    <section v-if="props.canFix && (props.fixes.length || props.fixesError)" class="pt-5">
      <h4 class="px-4 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {{ t('bookorbitpp.storyGuideReader.detail.sharedFixes') }}
      </h4>
      <p v-if="props.fixesError" class="px-4 text-sm text-destructive">{{ props.fixesError }}</p>
      <ul class="divide-y divide-border">
        <li v-for="fix in props.fixes" :key="fix.id" class="flex items-start gap-2 px-4 py-2">
          <div class="min-w-0 flex-1">
            <p class="line-clamp-2 text-sm text-foreground">{{ fixText(fix) }}</p>
            <p v-if="props.orphans.has(fix.id)" class="text-xs text-muted-foreground">{{ t('bookorbitpp.storyGuideReader.detail.orphaned') }}</p>
          </div>
          <Button v-if="canUndo(fix)" size="sm" variant="ghost" :disabled="props.undoing !== null" @click="handleUndo(fix)">
            <Undo2 aria-hidden="true" />
            {{ t('bookorbitpp.storyGuideReader.detail.undo') }}
          </Button>
        </li>
      </ul>
    </section>
  </article>
</template>
