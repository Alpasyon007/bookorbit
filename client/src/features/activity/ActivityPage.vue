<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { CalendarDays, LayoutGrid, Orbit } from '@lucide/vue'
import PageTitleRow from '@/components/page-header/PageTitleRow.vue'
import { useRouteTab } from '@/composables/useRouteTab'
import AchievementsTab from '@/features/achievements/components/AchievementsTab.vue'
import { useStatisticsConfig } from '@/features/statistics/composables/useStatisticsConfig'
import ActivityAchievements from './components/ActivityAchievements.vue'
import ActivityFilter from './components/ActivityFilter.vue'
import ActivityInsights from './components/ActivityInsights.vue'

const TABS = ['insights', 'achievements'] as const
type ActivityTab = (typeof TABS)[number]

const { t } = useI18n()
const { activeTab, selectTab } = useRouteTab<ActivityTab>({
  normalize: (value) => TABS.find((tab) => tab === value) ?? 'insights',
  availableTabs: TABS,
  fallback: 'insights',
})
// Before the charts mount, so their first request already carries the library filter.
useStatisticsConfig().init()

/** Achievements open on the orbit; the grid is the full medal cabinet with its filters. */
const showsGrid = ref(false)
const gridFilter = ref<'all' | 'in-progress'>('all')
const gridLabel = computed(() => (showsGrid.value ? t('bookorbitpp.activity.showOrbit') : t('bookorbitpp.activity.showGrid')))

function toggleGrid() {
  gridFilter.value = 'all'
  showsGrid.value = !showsGrid.value
}

function handleShowInProgress() {
  gridFilter.value = 'in-progress'
  showsGrid.value = true
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <PageTitleRow :title="t('bookorbitpp.activity.title')" :icon="CalendarDays">
      <template #actions>
        <ActivityFilter v-if="activeTab === 'insights'" />
        <button
          v-else
          type="button"
          class="flex size-10 items-center justify-center rounded-full text-foreground hover:bg-accent"
          :aria-label="gridLabel"
          data-testid="activity-grid-toggle"
          @click="toggleGrid"
        >
          <Orbit v-if="showsGrid" :size="19" aria-hidden="true" />
          <LayoutGrid v-else :size="19" aria-hidden="true" />
        </button>
      </template>
    </PageTitleRow>

    <div class="mx-auto grid w-full max-w-md grid-cols-2 rounded-full bg-muted p-1" role="tablist" :aria-label="t('bookorbitpp.activity.title')">
      <button
        v-for="tab in TABS"
        :key="tab"
        type="button"
        role="tab"
        class="h-9 rounded-full text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        :class="activeTab === tab ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'"
        :aria-selected="activeTab === tab"
        @click="selectTab(tab)"
      >
        {{ t(`bookorbitpp.activity.pageTabs.${tab}`) }}
      </button>
    </div>

    <ActivityInsights v-if="activeTab === 'insights'" />
    <AchievementsTab v-else-if="showsGrid" :key="gridFilter" :initial-filter="gridFilter" />
    <ActivityAchievements v-else @show-in-progress="handleShowInProgress" />
  </div>
</template>
