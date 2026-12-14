<script setup lang="ts" generic="T">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { LoaderCircle } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useShellVirtualizer } from '@/features/reading-history/composables/useShellVirtualizer'

const props = withDefaults(
  defineProps<{
    items: T[]
    keyOf: (item: T) => string
    hasMore: boolean
    loadingMore: boolean
    /** A first guess at a row's height; rows measure themselves once drawn. */
    estimateSize?: number
  }>(),
  { estimateSize: 120 },
)

const emit = defineEmits<{ loadMore: [] }>()

defineSlots<{ default(props: { item: T; index: number }): unknown }>()

const { t } = useI18n()

/** How close to the end of what is loaded the next page is asked for. */
const PREFETCH_ROWS = 8

const listEl = ref<HTMLElement | null>(null)
const count = computed(() => props.items.length)

const {
  items: virtualItems,
  totalSize,
  scrollMargin,
  measureElement,
} = useShellVirtualizer({
  listEl,
  count,
  estimateSize: () => props.estimateSize,
  getItemKey: (index) => {
    const item = props.items[index]
    return item === undefined ? String(index) : props.keyOf(item)
  },
  overscan: 6,
})

const rows = computed(() =>
  virtualItems.value.flatMap((virtual) => {
    const item = props.items[virtual.index]
    return item === undefined ? [] : [{ key: String(virtual.key), index: virtual.index, start: virtual.start - scrollMargin.value, item }]
  }),
)

watch(
  () => virtualItems.value.at(-1)?.index ?? -1,
  (lastIndex) => {
    if (lastIndex < 0 || !props.hasMore || props.loadingMore) return
    if (lastIndex >= props.items.length - PREFETCH_ROWS) emit('loadMore')
  },
)

function handleLoadMore() {
  emit('loadMore')
}
</script>

<template>
  <div ref="listEl" class="relative">
    <div class="relative" :style="{ height: `${totalSize}px` }">
      <div
        v-for="row in rows"
        :key="row.key"
        :ref="measureElement"
        :data-index="row.index"
        class="absolute inset-x-0 top-0"
        :style="{ transform: `translateY(${row.start}px)` }"
      >
        <slot :item="row.item" :index="row.index" />
      </div>
    </div>
    <div v-if="hasMore || loadingMore" class="flex justify-center py-4">
      <span v-if="loadingMore" class="inline-flex items-center gap-2 text-xs text-muted-foreground" role="status">
        <LoaderCircle :size="14" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
        {{ t('bookorbitpp.notebook.loadingMore') }}
      </span>
      <Button v-else variant="outline" size="sm" @click="handleLoadMore">{{ t('bookorbitpp.notebook.loadMore') }}</Button>
    </div>
  </div>
</template>
