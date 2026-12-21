<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AchievementCategoryGroup } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'
import { isLockedSecret } from '@/features/achievements/lib/achievement-display'
import { medalRarity } from '@/features/achievements/lib/medal-geometry'
import { achievementOrbit, ORBIT_SIZE, type OrbitDot } from '../lib/achievement-orbit'

/** Every medal as a dot on its category's ring. */
const props = defineProps<{ categories: readonly AchievementCategoryGroup[]; earned: number; total: number }>()
const emit = defineEmits<{ open: [key: string] }>()

const { t } = useI18n()
const rings = computed(() => achievementOrbit(props.categories))
const centre = ORBIT_SIZE / 2

function dotLabel({ item }: OrbitDot): string {
  const name = isLockedSecret(item) ? t('bookorbitpp.activity.orbit.secret') : item.name
  return item.earned ? t('bookorbitpp.activity.orbit.earned', { name }) : t('bookorbitpp.activity.orbit.locked', { name })
}

function openDot(dot: OrbitDot) {
  emit('open', dot.item.key)
}

function handleDotKey(event: KeyboardEvent, dot: OrbitDot) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  openDot(dot)
}
</script>

<template>
  <div class="mx-auto w-full max-w-[26rem]">
    <svg :viewBox="`0 0 ${ORBIT_SIZE} ${ORBIT_SIZE}`" class="w-full" role="group" :aria-label="t('bookorbitpp.activity.orbit.label')">
      <g v-for="ring in rings" :key="ring.key">
        <circle :cx="centre" :cy="centre" :r="ring.radius" fill="none" class="stroke-border" stroke-width="1" />
        <text
          :x="centre"
          :y="centre - ring.radius"
          text-anchor="middle"
          dominant-baseline="central"
          font-size="8.5"
          letter-spacing="0.6"
          stroke-width="7"
          paint-order="stroke"
          class="fill-muted-foreground stroke-background font-semibold uppercase"
        >
          {{ ring.label }}
        </text>
        <g
          v-for="dot in ring.dots"
          :key="dot.item.key"
          role="button"
          tabindex="0"
          class="group cursor-pointer outline-none"
          :aria-label="dotLabel(dot)"
          @click="openDot(dot)"
          @keydown="handleDotKey($event, dot)"
        >
          <circle :cx="dot.x" :cy="dot.y" r="11" fill="transparent" />
          <circle
            v-if="dot.item.earned"
            :cx="dot.x"
            :cy="dot.y"
            r="6"
            :fill="`var(--medal-${medalRarity(dot.item.rarity)}-body)`"
            :stroke="`var(--medal-${medalRarity(dot.item.rarity)}-highlight)`"
            stroke-width="1.2"
            class="group-focus-visible:stroke-foreground"
          />
          <circle
            v-else
            :cx="dot.x"
            :cy="dot.y"
            r="3.4"
            class="fill-background stroke-muted-foreground/60 group-focus-visible:stroke-foreground"
            stroke-width="1.2"
          />
        </g>
      </g>
      <text :x="centre" :y="centre - 4" text-anchor="middle" font-size="34" class="fill-foreground font-bold tabular-nums">
        {{ formatNumber(earned) }}
      </text>
      <text
        :x="centre"
        :y="centre + 16"
        text-anchor="middle"
        font-size="9.5"
        letter-spacing="0.8"
        class="fill-muted-foreground font-semibold uppercase"
      >
        {{ t('bookorbitpp.activity.orbit.of', { total: formatNumber(total) }) }}
      </text>
    </svg>
  </div>
</template>
