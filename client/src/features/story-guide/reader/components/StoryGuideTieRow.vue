<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Wrench } from '@lucide/vue'

import { tieTypeLabel } from '../lib/story-guide-fix-labels'
import type { RevealedEntry, RevealedTie } from '../lib/story-guide-reveal'

const props = defineProps<{
  tie: RevealedTie
  entryByKey: ReadonlyMap<string, RevealedEntry>
  canFix: boolean
  /** The entry whose page shows the tie, named without a link. */
  current?: string | null
}>()

const emit = defineEmits<{
  select: [key: string]
  fix: [tie: RevealedTie]
}>()

const { t } = useI18n()

const a = computed(() => props.entryByKey.get(props.tie.a) ?? null)
const b = computed(() => props.entryByKey.get(props.tie.b) ?? null)
const label = computed(() => tieTypeLabel(t, props.tie.type, props.tie.label))

function selectA() {
  if (a.value) emit('select', a.value.key)
}

function selectB() {
  if (b.value) emit('select', b.value.key)
}

function handleFix() {
  emit('fix', props.tie)
}
</script>

<template>
  <div v-if="a && b" class="flex items-start gap-2 px-4 py-2.5">
    <div class="min-w-0 flex-1 text-sm text-foreground">
      <p>
        <span v-if="props.current === a.key" class="font-medium">{{ a.name }}</span>
        <button v-else type="button" class="font-medium text-primary hover:underline" @click="selectA">{{ a.name }}</button>
        {{ ' ' }}<span class="text-muted-foreground">{{ label }}</span
        >{{ ' ' }}
        <span v-if="props.current === b.key" class="font-medium">{{ b.name }}</span>
        <button v-else type="button" class="font-medium text-primary hover:underline" @click="selectB">{{ b.name }}</button>
      </p>
      <p v-if="props.tie.quote" class="mt-0.5 line-clamp-2 text-xs italic text-muted-foreground">“{{ props.tie.quote }}”</p>
    </div>
    <button
      v-if="props.canFix"
      type="button"
      class="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      :aria-label="t('bookorbitpp.storyGuideReader.detail.fixTie')"
      @click="handleFix"
    >
      <Wrench :size="14" aria-hidden="true" />
    </button>
  </div>
</template>
