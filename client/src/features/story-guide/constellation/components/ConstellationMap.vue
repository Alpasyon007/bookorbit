<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import type { StoryGuideAnchor } from '@bookorbit/types'
import { usePanZoom } from '../composables/usePanZoom'
import { isShownAt, linkAt, type Constellation, type ConstellationNode } from '../lib/constellation'
import { LINK_STYLES, TAB_COLORS } from '../lib/constellation-style'

const props = defineProps<{ map: Constellation; step: StoryGuideAnchor | null; selected: string | null; label: string }>()
const emit = defineEmits<{ select: [key: string | null] }>()

const LABEL_ZOOM = 1.9
const STAR_COUNT = 90

const frame = ref<HTMLElement | null>(null)
const { width, height } = useElementSize(frame)
const pan = usePanZoom(
  { width, height },
  toRef(() => props.map.extent),
)
const { scale, transform, zoom, dragged, handlePointerDown, handlePointerMove, handlePointerEnd, handleWheel } = pan

/** The same sky every time: a fixed sequence, not random. */
const stars = Array.from({ length: STAR_COUNT }, (_, index) => {
  const part = (factor: number) => (index * factor) % 1
  return { x: part(0.6180339887) * 100, y: part(0.7548776662) * 100, r: 0.4 + part(0.569840291) * 0.9, opacity: 0.12 + part(0.3247179572) * 0.35 }
})

const nodes = computed(() => props.map.nodes.filter((node) => isShownAt(node.at, props.step)))
const clusters = computed(() => props.map.clusters.filter((cluster) => isShownAt(cluster.at, props.step)))
const edges = computed(() =>
  props.map.edges.flatMap((edge) => {
    const link = linkAt(edge, props.step)
    return link ? [{ ...edge, link }] : []
  }),
)
/** The chosen name and everything tied to it by now; null when nothing is chosen. */
const near = computed(() => {
  if (!props.selected) return null
  const keys = new Set([props.selected])
  for (const edge of edges.value) {
    if (edge.a.key === props.selected) keys.add(edge.b.key)
    if (edge.b.key === props.selected) keys.add(edge.a.key)
  }
  return keys
})

function touches(edge: { a: ConstellationNode; b: ConstellationNode }): boolean {
  return edge.a.key === props.selected || edge.b.key === props.selected
}

function edgeOpacity(edge: { a: ConstellationNode; b: ConstellationNode }): number {
  if (near.value) return touches(edge) ? 0.95 : 0.08
  return edge.a.cluster === edge.b.cluster ? 0.85 : 0.4
}

function nodeOpacity(node: ConstellationNode): number {
  return near.value && !near.value.has(node.key) ? 0.25 : 1
}

function showsLabel(node: ConstellationNode): boolean {
  if (near.value) return near.value.has(node.key)
  // Each group is already named after its busiest member, so names wait until the map is zoomed in.
  return zoom.value >= LABEL_ZOOM
}

function chooseNode(node: ConstellationNode): void {
  if (!dragged.value) emit('select', node.key === props.selected ? null : node.key)
}

function handleNodeKey(event: KeyboardEvent, node: ConstellationNode): void {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  emit('select', node.key === props.selected ? null : node.key)
}

function handleSkyClick(): void {
  if (!dragged.value) emit('select', null)
}

// A chosen name comes to the middle, near enough for the names tied to it to be read.
watch(
  () => props.selected,
  (key) => {
    const node = key ? props.map.nodes.find((candidate) => candidate.key === key) : null
    if (node) pan.focus(node.x, node.y, LABEL_ZOOM)
  },
)

defineExpose({ reset: pan.reset, moved: pan.moved })
</script>

<template>
  <div ref="frame" class="relative size-full overflow-hidden">
    <svg
      class="pointer-events-none absolute inset-0 size-full text-foreground"
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <circle v-for="(star, index) in stars" :key="index" :cx="star.x" :cy="star.y" :r="star.r * 0.22" :opacity="star.opacity" fill="currentColor" />
    </svg>
    <svg
      class="absolute inset-0 size-full cursor-grab touch-none select-none active:cursor-grabbing"
      :width="width"
      :height="height"
      role="group"
      :aria-label="label"
      data-testid="constellation-map"
      @pointerdown="handlePointerDown"
      @pointermove="handlePointerMove"
      @pointerup="handlePointerEnd"
      @pointercancel="handlePointerEnd"
      @pointerleave="handlePointerEnd"
      @wheel.prevent="handleWheel"
      @click="handleSkyClick"
    >
      <g :transform="transform">
        <text
          v-for="cluster in clusters"
          :key="`cluster:${cluster.key}`"
          :x="cluster.x"
          :y="cluster.y - cluster.radius - 4"
          :font-size="10 / scale"
          text-anchor="middle"
          class="fill-muted-foreground"
          :opacity="near ? 0.3 : 0.85"
        >
          {{ $t('bookorbitpp.constellation.around', { name: cluster.name }) }}
        </text>
        <line
          v-for="edge in edges"
          :key="edge.key"
          :x1="edge.a.x"
          :y1="edge.a.y"
          :x2="edge.b.x"
          :y2="edge.b.y"
          :stroke="LINK_STYLES[edge.link].color"
          :stroke-dasharray="LINK_STYLES[edge.link].dash"
          :stroke-width="(near && touches(edge) ? 1.8 : 1.1) / Math.sqrt(scale)"
          :opacity="edgeOpacity(edge)"
          stroke-linecap="round"
        />
        <g
          v-for="node in nodes"
          :key="node.key"
          role="button"
          tabindex="0"
          class="group cursor-pointer outline-none"
          :aria-label="node.name"
          :aria-pressed="node.key === selected"
          :opacity="nodeOpacity(node)"
          data-testid="constellation-node"
          @click.stop="chooseNode(node)"
          @keydown="handleNodeKey($event, node)"
        >
          <circle :cx="node.x" :cy="node.y" :r="Math.max(node.radius * 2, 14 / scale)" :fill="TAB_COLORS[node.tab]" opacity="0.13" />
          <circle
            :cx="node.x"
            :cy="node.y"
            :r="node.radius"
            :fill="TAB_COLORS[node.tab]"
            class="stroke-transparent group-focus-visible:stroke-foreground"
            :class="node.key === selected ? 'stroke-foreground' : ''"
            stroke-width="2"
          />
          <circle :cx="node.x" :cy="node.y" :r="node.radius * 0.38" class="fill-background" opacity="0.55" />
          <text
            v-if="showsLabel(node)"
            :x="node.x"
            :y="node.y + node.radius + 12 / scale"
            :font-size="11 / scale"
            :stroke-width="3 / scale"
            text-anchor="middle"
            paint-order="stroke"
            class="fill-foreground stroke-background font-medium"
          >
            {{ node.name }}
          </text>
        </g>
      </g>
    </svg>
  </div>
</template>
