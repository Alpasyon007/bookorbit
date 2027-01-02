<script setup lang="ts">
import { computed, useId, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronLeft, ChevronRight, SlidersHorizontal } from '@lucide/vue'
import ReaderSegmentedControl from '@/features/reader/shared/components/ReaderSegmentedControl.vue'
import {
  PAGE_TURN_STYLES,
  TAP_ZONE_LAYOUTS,
  TAP_ZONES,
  type PageTurnStyle,
  type TapAction,
  type TapZone,
  type TapZoneLayout,
} from '../lib/page-turning'

const props = defineProps<{ turnStyle: PageTurnStyle; tapZones: TapZoneLayout }>()

const emit = defineEmits<{
  'update:turnStyle': [style: PageTurnStyle]
  'update:tapZones': [layout: TapZoneLayout]
}>()

const { t } = useI18n()

const zonesHeadingId = useId()

const styleOptions = computed(() => PAGE_TURN_STYLES.map((value) => ({ value, label: t(`bookorbitpp.readerChrome.turning.style.${value}`) })))

const layouts = computed(() =>
  TAP_ZONE_LAYOUTS.map((id) => ({
    id,
    zones: TAP_ZONES[id],
    label: t(`bookorbitpp.readerChrome.turning.zones.${id}`),
    selected: props.tapZones === id,
  })),
)

const actionIcon: Record<TapAction, Component> = { back: ChevronLeft, next: ChevronRight, controls: SlidersHorizontal }
const actionClass: Record<TapAction, string> = {
  back: 'bg-foreground/15',
  next: 'bg-foreground/25',
  controls: 'bg-transparent',
}

function zoneStyle(zone: TapZone) {
  return { left: `${zone.left}%`, top: `${zone.top}%`, width: `${zone.width}%`, height: `${zone.height}%` }
}

function setStyle(style: string) {
  emit('update:turnStyle', style as PageTurnStyle)
}

function setZones(layout: TapZoneLayout) {
  emit('update:tapZones', layout)
}

const headingClass = 'mb-2 text-xs font-semibold text-muted-foreground'
</script>

<template>
  <div class="space-y-4 py-2" data-testid="page-turn-settings">
    <div>
      <p :class="headingClass">{{ t('bookorbitpp.readerChrome.turning.style.title') }}</p>
      <ReaderSegmentedControl
        :options="styleOptions"
        :model-value="turnStyle"
        :aria-label="t('bookorbitpp.readerChrome.turning.style.title')"
        @update:model-value="setStyle"
      />
    </div>

    <div>
      <p :id="zonesHeadingId" :class="headingClass">{{ t('bookorbitpp.readerChrome.turning.zones.title') }}</p>
      <div class="grid grid-cols-3 gap-2" role="group" :aria-labelledby="zonesHeadingId">
        <button
          v-for="layout in layouts"
          :key="layout.id"
          type="button"
          class="min-w-0 rounded-xl text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          :aria-pressed="layout.selected"
          :data-tap-zones="layout.id"
          @click="setZones(layout.id)"
        >
          <!-- A picture of the page, so its sides stay put in right-to-left interfaces. -->
          <span
            dir="ltr"
            aria-hidden="true"
            class="relative mx-auto block h-24 w-full max-w-28 overflow-hidden rounded-xl border-2 bg-background"
            :class="layout.selected ? 'border-foreground' : 'border-border'"
          >
            <span
              v-for="zone in layout.zones"
              :key="zone.action"
              class="absolute flex items-center justify-center text-foreground"
              :class="actionClass[zone.action]"
              :style="zoneStyle(zone)"
            >
              <component :is="actionIcon[zone.action]" :size="zone.action === 'controls' ? 14 : 18" />
            </span>
          </span>
          <span class="mt-1 block truncate text-xs leading-4" :class="layout.selected ? 'font-medium' : 'text-muted-foreground'">{{
            layout.label
          }}</span>
        </button>
      </div>
      <p class="mt-2 text-xs text-muted-foreground" aria-live="polite">{{ t(`bookorbitpp.readerChrome.turning.zonesHint.${tapZones}`) }}</p>
    </div>
  </div>
</template>
