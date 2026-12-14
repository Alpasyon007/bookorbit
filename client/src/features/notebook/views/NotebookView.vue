<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { NotebookPen } from '@lucide/vue'
import PageTitleRow from '@/components/page-header/PageTitleRow.vue'
import { useAuth } from '@/features/auth/composables/useAuth'
import NotebookBooksSection from '../components/NotebookBooksSection.vue'
import NotebookEntriesSection from '../components/NotebookEntriesSection.vue'
import NotebookOnThisDaySection from '../components/NotebookOnThisDaySection.vue'
import NotebookReviewSection from '../components/NotebookReviewSection.vue'
import NotebookSideRail from '../components/NotebookSideRail.vue'
import NotebookState from '../components/NotebookState.vue'
import NotebookTrashSection from '../components/NotebookTrashSection.vue'
import { useNotebookOverview } from '../composables/useNotebookOverview'
import { dateKeyIn, resolveNotebookTimeZone } from '../lib/notebook-dates'
import { isNotebookUnavailable } from '../lib/notebook-errors'
import { NOTEBOOK_ROUTE, NOTEBOOK_VIEWS, normalizeNotebookView, type NotebookView } from '../lib/notebook-routes'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { user } = useAuth()

const view = computed(() => normalizeNotebookView(route.query.view))
const timeZone = computed(() => resolveNotebookTimeZone(user.value?.settings?.timezone))
const today = computed(() => dateKeyIn(new Date(), timeZone.value))

const base = useNotebookOverview(() => ({}))
const unavailable = computed(() => isNotebookUnavailable(base.error.value))

const VIEW_LABEL_KEYS: Record<NotebookView, string> = {
  entries: 'bookorbitpp.notebook.views.entries',
  books: 'bookorbitpp.notebook.views.books',
  review: 'bookorbitpp.notebook.views.review',
  'on-this-day': 'bookorbitpp.notebook.views.onThisDay',
  trash: 'bookorbitpp.notebook.views.trash',
}

const tabs = computed(() => NOTEBOOK_VIEWS.map((value) => ({ value, label: t(VIEW_LABEL_KEYS[value]) })))

function select(value: NotebookView) {
  if (value === view.value) return
  const query = { ...route.query }
  if (value === 'entries') delete query.view
  else query.view = value
  void router.replace({ name: NOTEBOOK_ROUTE, query })
}

function handleChanged() {
  void base.reload()
}
</script>

<template>
  <div class="flex w-full flex-col gap-4 pb-6 pt-2">
    <PageTitleRow
      :eyebrow="t('components.sidebar.zones.reading')"
      :title="t('bookorbitpp.notebook.title')"
      :icon="NotebookPen"
      heading-test-id="notebook-heading"
    />

    <NotebookState v-if="unavailable" state="unavailable" />

    <template v-else>
      <nav class="-mx-1 flex gap-1 overflow-x-auto border-b border-border px-1 scrollbar-none" :aria-label="t('bookorbitpp.notebook.views.label')">
        <button
          v-for="tab in tabs"
          :key="tab.value"
          type="button"
          class="-mb-px h-10 shrink-0 border-b-2 px-3 text-sm font-medium transition-colors"
          :class="view === tab.value ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'"
          :aria-current="view === tab.value ? 'page' : undefined"
          :data-view="tab.value"
          @click="select(tab.value)"
        >
          {{ tab.label }}
        </button>
      </nav>

      <div class="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_19rem] xl:items-start">
        <div class="min-w-0">
          <NotebookEntriesSection v-if="view === 'entries'" :base-overview="base.overview.value" @changed="handleChanged" />
          <NotebookBooksSection v-else-if="view === 'books'" />
          <NotebookReviewSection v-else-if="view === 'review'" :today="today" />
          <NotebookOnThisDaySection v-else-if="view === 'on-this-day'" :today="today" :time-zone="timeZone" />
          <NotebookTrashSection v-else @changed="handleChanged" />
        </div>
        <NotebookSideRail v-if="base.overview.value" class="hidden xl:sticky xl:top-2 xl:flex" :overview="base.overview.value" />
      </div>
    </template>
  </div>
</template>
