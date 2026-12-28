<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ChevronDown, NotebookPen } from '@lucide/vue'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { normalizeBookDetailTab, type BookDetailTab } from '@/features/book/lib/book-detail-tabs'
import { useTabOverflow } from '@/features/book/composables/useTabOverflow'
import { isAppShellActive } from '@/features/app-shell/composables/useAppShell'
import { notebookBookLocation } from '@/features/notebook/lib/notebook-routes'
import { usePublicDemo } from '@/composables/usePublicDemo'

const props = defineProps<{ bookId: number; canEditMetadata?: boolean; hasChapters?: boolean }>()
const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const { publicDemo } = usePublicDemo()

interface TabEntry {
  key: string
  label: string
  tab?: BookDetailTab
  to?: RouteLocationRaw
}

const TAB_CLASS =
  'inline-flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-[15px] font-semibold transition-colors sm:text-sm sm:font-medium'
const IDLE_CLASS = 'border-transparent text-muted-foreground hover:text-foreground'

const activeTab = computed(() => {
  const requested = normalizeBookDetailTab(route.query.tab)
  return requested === 'edit' && !props.canEditMetadata ? 'details' : requested
})

const entries = computed<TabEntry[]>(() => {
  const result: TabEntry[] = [{ key: 'details', label: t('book.detail.tabs.details'), tab: 'details' }]
  if (props.canEditMetadata) result.push({ key: 'edit', label: t('book.detail.tabs.editMetadata'), tab: 'edit' })
  if (!publicDemo.value) result.push({ key: 'files', label: t('book.detail.tabs.files'), tab: 'files' })
  if (props.hasChapters) result.push({ key: 'chapters', label: t('book.detail.tabs.chapters'), tab: 'chapters' })
  result.push({ key: 'reading-log', label: t('book.detail.tabs.readingLog'), tab: 'reading-log' })
  result.push({ key: 'highlights', label: t('book.detail.tabs.highlights'), tab: 'highlights' })
  // The book's notebook lives on its own page, so it is a link rather than a tab.
  if (isAppShellActive()) result.push({ key: 'notebook', label: t('bookorbitpp.notebook.entryPoint'), to: notebookBookLocation(props.bookId) })
  return result
})

// The row never scrolls: tabs that do not fit move to a More menu, and the open tab always stays in the row.
const strip = ref<HTMLElement | null>(null)
const ruler = ref<HTMLElement | null>(null)
const activeIndex = computed(() => entries.value.findIndex((entry) => entry.tab === activeTab.value))
const { visible } = useTabOverflow(
  strip,
  ruler,
  () => entries.value.length,
  () => activeIndex.value,
)
const shown = computed(() => visible.value.map((index) => entries.value[index]!).filter(Boolean))
const overflow = computed(() => entries.value.filter((_, index) => !visible.value.includes(index)))

function navigate(tab: BookDetailTab) {
  router.push({ name: 'book-detail', params: { bookId: props.bookId }, query: { tab } })
}

function handleOverflowSelect(entry: TabEntry) {
  if (entry.to) router.push(entry.to)
  else if (entry.tab) navigate(entry.tab)
}
</script>

<template>
  <div ref="strip" class="relative flex min-w-0 flex-1 items-stretch overflow-hidden">
    <template v-for="entry in shown" :key="entry.key">
      <RouterLink v-if="entry.to" :to="entry.to" :class="[TAB_CLASS, IDLE_CLASS]" data-testid="book-notebook-link">
        <NotebookPen :size="14" aria-hidden="true" />
        {{ entry.label }}
      </RouterLink>
      <button
        v-else
        :class="[TAB_CLASS, activeTab === entry.tab ? 'border-primary text-foreground' : IDLE_CLASS]"
        :aria-current="activeTab === entry.tab ? 'page' : undefined"
        @click="navigate(entry.tab!)"
      >
        {{ entry.label }}
      </button>
    </template>

    <DropdownMenu v-if="overflow.length > 0">
      <DropdownMenuTrigger as-child>
        <button :class="[TAB_CLASS, IDLE_CLASS]" data-testid="book-tabs-more">
          {{ t('bookorbitpp.bookDetail.moreTabs') }}
          <ChevronDown :size="14" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="min-w-44">
        <DropdownMenuItem v-for="entry in overflow" :key="entry.key" class="gap-2" @select="handleOverflowSelect(entry)">
          <NotebookPen v-if="entry.to" :size="14" aria-hidden="true" />
          {{ entry.label }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>

    <div ref="ruler" aria-hidden="true" class="pointer-events-none invisible absolute start-0 top-0 flex h-full">
      <span v-for="entry in entries" :key="entry.key" :class="TAB_CLASS">
        <NotebookPen v-if="entry.to" :size="14" />
        {{ entry.label }}
      </span>
      <span :class="TAB_CLASS">
        {{ t('bookorbitpp.bookDetail.moreTabs') }}
        <ChevronDown :size="14" />
      </span>
    </div>
  </div>
</template>
