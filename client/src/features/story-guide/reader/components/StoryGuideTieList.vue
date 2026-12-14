<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import StoryGuideTieRow from './StoryGuideTieRow.vue'
import { useIncrementalList } from '../composables/useIncrementalList'
import type { TieGroup } from '../lib/story-guide-browse'
import type { RevealedEntry, RevealedTie } from '../lib/story-guide-reveal'

type TieListRow = { kind: 'group'; group: TieGroup['group'] } | { kind: 'tie'; tie: RevealedTie }

const props = defineProps<{
  groups: readonly TieGroup[]
  entryByKey: ReadonlyMap<string, RevealedEntry>
  canFix: boolean
}>()

const emit = defineEmits<{
  select: [key: string]
  fix: [tie: RevealedTie]
}>()

const { t } = useI18n()

const rows = computed<TieListRow[]>(() =>
  props.groups.flatMap((group) => [{ kind: 'group' as const, group: group.group }, ...group.ties.map((tie) => ({ kind: 'tie' as const, tie }))]),
)
const { visible, hasMore, more, sentinel } = useIncrementalList(
  rows,
  computed(() => 'ties'),
)

function rowKey(row: TieListRow): string {
  return row.kind === 'group' ? `group:${row.group}` : row.tie.key
}

function handleSelect(key: string) {
  emit('select', key)
}

function handleFix(tie: RevealedTie) {
  emit('fix', tie)
}
</script>

<template>
  <div>
    <p v-if="!props.groups.length" class="px-4 py-8 text-center text-sm text-muted-foreground">
      {{ t('bookorbitpp.storyGuideReader.states.noTies') }}
    </p>
    <template v-for="row in visible" :key="rowKey(row)">
      <h3
        v-if="row.kind === 'group'"
        class="sticky top-0 z-[1] border-b border-border bg-card px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
      >
        {{ t(`bookorbitpp.storyGuideReader.tieGroups.${row.group}`) }}
      </h3>
      <StoryGuideTieRow
        v-else
        :tie="row.tie"
        :entry-by-key="props.entryByKey"
        :can-fix="props.canFix"
        class="border-b border-border"
        @select="handleSelect"
        @fix="handleFix"
      />
    </template>
    <div v-if="hasMore" ref="sentinel" class="flex justify-center px-4 py-3">
      <button type="button" class="text-sm font-medium text-primary hover:underline" @click="more">
        {{ t('bookorbitpp.storyGuideReader.list.showMore') }}
      </button>
    </div>
  </div>
</template>
