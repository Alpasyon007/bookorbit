<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Tag } from '@lucide/vue'
import type { NotebookOverview } from '@bookorbit/types'
import { formatNumber } from '@/i18n/formatters'
import AnnotationColorNamesDialog from '@/features/annotations/components/AnnotationColorNamesDialog.vue'
import { useAnnotationColorNames } from '@/features/annotations/composables/useAnnotationColorNames'
import { annotationSourceKey } from '@/features/annotations/lib/source-label'
import { isAppShellActive } from '@/features/app-shell/composables/useAppShell'

const props = defineProps<{ overview: NotebookOverview; title?: string }>()

const { t } = useI18n()
const canEditColorNames = isAppShellActive()
const colorNames = useAnnotationColorNames()
const namesOpen = ref(false)

const COLOR_PREVIEW = 8

const stats = computed(() => [
  { key: 'total', value: props.overview.total },
  { key: 'books', value: props.overview.books },
  { key: 'starred', value: props.overview.starred },
  { key: 'withNotes', value: props.overview.withNotes },
])

const colorTotal = computed(() =>
  Math.max(
    1,
    props.overview.colors.reduce((sum, entry) => sum + entry.count, 0),
  ),
)
const colors = computed(() => props.overview.colors.slice(0, COLOR_PREVIEW))
const colorKeys = computed(() => props.overview.colors.map((entry) => entry.color))

function colorName(hex: string): string {
  return colorNames.displayName(hex, t)
}

function handleOpenNames() {
  namesOpen.value = true
}

function handleCloseNames() {
  namesOpen.value = false
}

onMounted(() => {
  if (canEditColorNames) void colorNames.load()
})
</script>

<template>
  <aside class="flex flex-col overflow-hidden rounded-xl border border-border bg-card" data-testid="notebook-side-rail">
    <header class="flex h-[42px] items-center border-b border-border px-3">
      <h2 class="truncate text-[13px] font-bold text-foreground">{{ title ?? t('bookorbitpp.notebook.rail.title') }}</h2>
    </header>

    <dl class="grid grid-cols-2 gap-px bg-border">
      <div v-for="stat in stats" :key="stat.key" class="bg-card px-3 py-2.5">
        <dt class="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          {{ t(`bookorbitpp.notebook.rail.${stat.key}`) }}
        </dt>
        <dd class="mt-0.5 text-lg font-bold tabular-nums text-foreground">{{ formatNumber(stat.value) }}</dd>
      </div>
    </dl>

    <section v-if="overview.approximate > 0" class="border-t border-border px-3 py-2.5 text-[11.5px] text-[var(--pill-repaired)]">
      {{ t('bookorbitpp.notebook.rail.approximate', { count: overview.approximate }) }}
    </section>

    <section class="border-t border-border px-3 pb-3 pt-2.5">
      <div class="mb-2 flex items-center gap-2">
        <h3 class="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{{ t('bookorbitpp.notebook.rail.colours') }}</h3>
        <button
          type="button"
          class="ml-auto inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          v-if="canEditColorNames"
          data-testid="rail-name-colors"
          @click="handleOpenNames"
        >
          <Tag :size="11" />
          {{ t('bookorbitpp.notebook.colorNames.open') }}
        </button>
      </div>
      <div v-if="colors.length > 0" class="flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span
          v-for="entry in colors"
          :key="entry.color"
          class="h-full"
          :style="{ width: `${(entry.count / colorTotal) * 100}%`, backgroundColor: entry.color }"
        />
      </div>
      <ul v-if="colors.length > 0" class="mt-2 grid gap-1">
        <li v-for="entry in colors" :key="entry.color" class="flex items-center gap-2 text-[12px]">
          <span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: entry.color }" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate text-foreground">{{ colorName(entry.color) }}</span>
          <span class="tabular-nums text-muted-foreground">{{ formatNumber(entry.count) }}</span>
        </li>
      </ul>
      <p v-else class="text-[11.5px] text-muted-foreground">{{ t('bookorbitpp.notebook.rail.noColours') }}</p>
    </section>

    <section v-if="overview.origins.length > 0" class="border-t border-border px-3 pb-3 pt-2.5">
      <h3 class="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{{ t('bookorbitpp.notebook.rail.sources') }}</h3>
      <div class="flex flex-wrap gap-x-3 gap-y-1">
        <span v-for="entry in overview.origins" :key="entry.origin" class="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
          <span class="size-1.5 rounded-full" :style="{ backgroundColor: `var(--pill-${entry.origin})` }" aria-hidden="true" />
          {{ t(annotationSourceKey(entry.origin)) }}
          <b class="font-semibold text-foreground">{{ formatNumber(entry.count) }}</b>
        </span>
      </div>
    </section>

    <AnnotationColorNamesDialog v-if="canEditColorNames" :open="namesOpen" :extra-colors="colorKeys" @close="handleCloseNames" />
  </aside>
</template>
