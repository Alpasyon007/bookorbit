<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, Maximize, Pause, Play, X } from '@lucide/vue'
import { STORY_GUIDE_FIX_TABS, type StoryGuideSectionInfo } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { SheetDescription, SheetTitle } from '@/components/ui/sheet'
import type { PersonalGuide } from '../../reader/lib/story-guide-edits'
import { useConstellationReplay } from '../composables/useConstellationReplay'
import { buildConstellation, CONSTELLATION_LINKS, isShownAt } from '../lib/constellation'
import { LINK_STYLES, TAB_COLORS } from '../lib/constellation-style'
import ConstellationMap from './ConstellationMap.vue'

/** The guide's people, places and terms as a map of who is tied to whom, up to the reader's page. */
const props = defineProps<{ guide: PersonalGuide; sections: readonly StoryGuideSectionInfo[] }>()
const emit = defineEmits<{ back: []; close: []; open: [key: string] }>()

const PREFIX = 'bookorbitpp.constellation'
const { t } = useI18n()

const map = computed(() => buildConstellation(props.guide.entries, props.guide.ties))
const { index, last, step, playing, toggle, seek } = useConstellationReplay(map)
const mapView = ref<InstanceType<typeof ConstellationMap> | null>(null)

const selectedKey = ref<string | null>(null)
const selected = computed(() => {
  const node = map.value.nodes.find((candidate) => candidate.key === selectedKey.value)
  return node && isShownAt(node.at, step.value) ? (props.guide.entryByKey.get(node.key) ?? null) : null
})

const usedTabs = computed(() => STORY_GUIDE_FIX_TABS.filter((tab) => map.value.nodes.some((node) => node.tab === tab)))
const usedLinks = computed(() => CONSTELLATION_LINKS.filter((link) => map.value.edges.some((edge) => edge.links.some((item) => item.link === link))))

const placeLabel = computed(() => {
  if (!step.value) return t(`${PREFIX}.upToHere`)
  const place = props.sections.findIndex((section) => section.s === step.value!.s)
  return t(`${PREFIX}.upTo`, { title: props.sections[place]?.title ?? t(`${PREFIX}.section`, { number: place + 1 }) })
})

watch(map, () => {
  if (selectedKey.value && !props.guide.entryByKey.has(selectedKey.value)) selectedKey.value = null
})

function handleSelect(key: string | null) {
  selectedKey.value = key
}

function handleSeek(event: Event) {
  seek(Number((event.target as HTMLInputElement).value))
}

function handleOpenEntry() {
  if (selected.value) emit('open', selected.value.key)
}

function handleFit() {
  mapView.value?.reset()
}

function handleBack() {
  emit('back')
}

function handleClose() {
  emit('close')
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col" data-testid="constellation">
    <header class="flex items-center gap-1 px-2 pt-2 pb-1">
      <button
        type="button"
        class="flex size-10 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted"
        :aria-label="t(`${PREFIX}.back`)"
        @click="handleBack"
      >
        <ArrowLeft :size="20" class="rtl:rotate-180" aria-hidden="true" />
      </button>
      <div class="min-w-0 flex-1 text-center">
        <SheetTitle class="truncate text-base font-semibold text-foreground">{{ t(`${PREFIX}.title`) }}</SheetTitle>
        <SheetDescription class="sr-only">{{ t(`${PREFIX}.description`) }}</SheetDescription>
      </div>
      <button
        type="button"
        class="flex size-10 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted"
        :aria-label="t(`${PREFIX}.close`)"
        @click="handleClose"
      >
        <X :size="20" aria-hidden="true" />
      </button>
    </header>

    <div v-if="map.nodes.length === 0" class="flex flex-1 items-center justify-center px-8 py-12 text-center text-sm text-muted-foreground">
      {{ t(`${PREFIX}.empty`) }}
    </div>
    <template v-else>
      <ul class="flex flex-wrap justify-center gap-x-4 gap-y-1 px-4 text-[11px] text-muted-foreground">
        <li v-for="tab in usedTabs" :key="tab" class="flex items-center gap-1.5">
          <span class="size-2 rounded-full" :style="{ backgroundColor: TAB_COLORS[tab] }" aria-hidden="true" />
          {{ t(`bookorbitpp.storyGuideReader.tabs.${tab}`) }}
        </li>
      </ul>

      <div class="relative min-h-0 flex-1">
        <ConstellationMap
          ref="mapView"
          :map="map"
          :step="step"
          :selected="selected?.key ?? null"
          :label="t(`${PREFIX}.mapLabel`, { count: map.nodes.length })"
          @select="handleSelect"
        />
        <button
          v-if="mapView?.moved"
          type="button"
          class="absolute end-3 top-3 flex size-10 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm hover:bg-muted"
          :aria-label="t(`${PREFIX}.fit`)"
          @click="handleFit"
        >
          <Maximize :size="16" aria-hidden="true" />
        </button>
      </div>

      <ul class="flex flex-wrap justify-center gap-x-4 gap-y-1 px-4 py-2 text-[11px] text-muted-foreground">
        <li v-for="link in usedLinks" :key="link" class="flex items-center gap-1.5">
          <svg width="18" height="4" aria-hidden="true">
            <line
              x1="1"
              y1="2"
              x2="17"
              y2="2"
              stroke-width="2"
              stroke-linecap="round"
              :stroke="LINK_STYLES[link].color"
              :stroke-dasharray="LINK_STYLES[link].dash"
            />
          </svg>
          {{ t(`${PREFIX}.links.${link}`) }}
        </li>
      </ul>

      <div class="space-y-3 border-t border-border bg-card px-4 pt-3 pb-[max(1rem,var(--safe-area-inset-bottom,env(safe-area-inset-bottom)))]">
        <div v-if="selected" class="flex items-center gap-3" data-testid="constellation-selected">
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold text-foreground">{{ selected.name }}</p>
            <p v-if="selected.line" class="line-clamp-2 text-xs text-muted-foreground">{{ selected.line.text }}</p>
          </div>
          <Button size="sm" variant="outline" class="shrink-0" @click="handleOpenEntry">{{ t(`${PREFIX}.openEntry`) }}</Button>
        </div>
        <div v-if="last > 0" class="flex items-center gap-3">
          <button
            type="button"
            class="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
            :aria-label="playing ? t(`${PREFIX}.pause`) : t(`${PREFIX}.play`)"
            data-testid="constellation-play"
            @click="toggle"
          >
            <Pause v-if="playing" :size="18" class="fill-current" aria-hidden="true" />
            <Play v-else :size="18" class="ms-0.5 fill-current" aria-hidden="true" />
          </button>
          <div class="min-w-0 flex-1">
            <p class="truncate text-xs font-medium text-foreground">{{ placeLabel }}</p>
            <input
              type="range"
              class="mt-1.5 h-5 w-full accent-primary"
              min="0"
              :max="last"
              :value="index"
              :aria-label="t(`${PREFIX}.slider`)"
              :aria-valuetext="placeLabel"
              @input="handleSeek"
            />
          </div>
        </div>
        <p v-if="map.omitted > 0" class="text-[11px] text-muted-foreground">{{ t(`${PREFIX}.omitted`, { count: map.omitted }) }}</p>
      </div>
    </template>
  </div>
</template>
