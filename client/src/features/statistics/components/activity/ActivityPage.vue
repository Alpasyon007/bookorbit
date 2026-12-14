<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { BarChart3, CalendarDays, Gauge, Rabbit, Shapes, Sparkles, Timer } from '@lucide/vue'
import type { UserSettings } from '@bookorbit/types'
import PageTitleRow from '@/components/page-header/PageTitleRow.vue'
import { useAuth } from '@/features/auth/composables/useAuth'
import { dateKeyInTimeZone } from '@/features/achievements/lib/achievement-reset'
import { useActivityCalendar } from '../../composables/useActivityStatistics'
import { useStatisticsConfig } from '../../composables/useStatisticsConfig'
import { isDayInYear } from '../../lib/activity-calendar'
import { A } from '../../lib/activity-format'
import ActivityCalendarCard from './ActivityCalendarCard.vue'
import ActivityCompletionSpeedCard from './ActivityCompletionSpeedCard.vue'
import ActivityDaySheet from './ActivityDaySheet.vue'
import ActivityGenreTimeCard from './ActivityGenreTimeCard.vue'
import ActivityPaceCard from './ActivityPaceCard.vue'
import ActivitySessionPatternsCard from './ActivitySessionPatternsCard.vue'

const TABS = [
  { id: 'sessions', key: 'sessionPatterns', icon: Timer },
  { id: 'speed', key: 'completionSpeed', icon: Rabbit },
  { id: 'genres', key: 'genreTime', icon: Shapes },
  { id: 'pace', key: 'pace', icon: Gauge },
] as const

type ActivityTab = (typeof TABS)[number]['id']

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { user } = useAuth()
const { init } = useStatisticsConfig()

// Same order as the statistics page: the saved library filter must be in place before cards fetch.
init()

const timeZone = computed(() => (user.value?.settings as UserSettings | undefined)?.timezone ?? 'UTC')
const today = computed(() => dateKeyInTimeZone(new Date(), timeZone.value))
const currentYear = computed(() => Number(today.value.slice(0, 4)))

function firstQuery(value: unknown): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' ? raw : undefined
}

const year = computed(() => {
  const raw = Number(firstQuery(route.query.year))
  return Number.isInteger(raw) && raw >= 1970 && raw <= currentYear.value ? raw : currentYear.value
})
const day = computed(() => {
  const raw = firstQuery(route.query.day)
  return raw && isDayInYear(raw, Number(raw.slice(0, 4))) && raw <= today.value ? raw : null
})
const activeTab = computed<ActivityTab>(() => {
  const raw = firstQuery(route.query.tab)
  return TABS.some((tab) => tab.id === raw) ? (raw as ActivityTab) : 'sessions'
})
const visited = ref(new Set<ActivityTab>([activeTab.value]))

watch(activeTab, (tab) => {
  visited.value = new Set(visited.value).add(tab)
})

const { data: calendar, status: calendarStatus, reload: reloadCalendar } = useActivityCalendar(year)
const years = computed(() => {
  const known = calendar.value?.availableYears ?? []
  return [...new Set([...known, currentYear.value, year.value])].sort((a, b) => b - a)
})
const yearReviewLink = computed(() => (router.hasRoute('year-review') ? { name: 'year-review', params: { year: String(year.value) } } : null))

const tabRefs = useTemplateRef<HTMLButtonElement[]>('tabButtons')

function updateQuery(patch: Record<string, string | undefined>): void {
  const query = { ...route.query, ...patch }
  for (const key of Object.keys(patch)) if (patch[key] === undefined) delete query[key]
  void router.replace({ query })
}

function handleChangeYear(next: number): void {
  updateQuery({ year: next === currentYear.value ? undefined : String(next) })
}

function handleSelectDay(next: string): void {
  updateQuery({ day: next })
}

function handleCloseDay(): void {
  updateQuery({ day: undefined })
}

function handleRetryCalendar(): void {
  void reloadCalendar()
}

function selectTab(tab: ActivityTab): void {
  updateQuery({ tab: tab === 'sessions' ? undefined : tab })
}

function handleTabKeydown(event: KeyboardEvent, position: number): void {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  if (!step && event.key !== 'Home' && event.key !== 'End') return
  event.preventDefault()
  let next = (position + step + TABS.length) % TABS.length
  if (event.key === 'Home') next = 0
  if (event.key === 'End') next = TABS.length - 1
  selectTab(TABS[next]!.id)
  tabRefs.value?.[next]?.focus()
}

onMounted(() => {
  if (route.query.year && year.value !== Number(firstQuery(route.query.year))) updateQuery({ year: undefined })
})
</script>

<template>
  <div class="flex flex-col gap-5 pt-2 pb-8">
    <PageTitleRow :eyebrow="t('components.sidebar.zones.reading')" :title="t(`${A}title`)" :icon="CalendarDays">
      <template #actions>
        <div class="flex items-center gap-2">
          <RouterLink
            :to="{ name: 'statistics', query: { tab: 'user' } }"
            class="flex h-8 items-center gap-1.5 rounded-md bg-muted px-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/70"
          >
            <BarChart3 class="size-3.5" aria-hidden="true" />
            {{ t(`${A}backToStatistics`) }}
          </RouterLink>
          <RouterLink
            v-if="yearReviewLink"
            :to="yearReviewLink"
            class="flex h-8 items-center gap-1.5 rounded-md bg-primary px-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Sparkles class="size-3.5" aria-hidden="true" />
            {{ t(`${A}openYearReview`) }}
          </RouterLink>
        </div>
      </template>
    </PageTitleRow>

    <ActivityCalendarCard
      :year
      :years
      :today
      :data="calendar"
      :status="calendarStatus"
      @change-year="handleChangeYear"
      @select-day="handleSelectDay"
      @retry="handleRetryCalendar"
    />

    <section class="flex flex-col gap-3" :aria-label="t(`${A}details.title`)">
      <div class="-mx-1 overflow-x-auto px-1 [scrollbar-width:none]">
        <div class="inline-flex min-w-max items-center gap-1 rounded-lg bg-muted p-1" role="tablist" :aria-label="t(`${A}details.title`)">
          <button
            v-for="(tab, position) in TABS"
            :id="`activity-tab-${tab.id}`"
            ref="tabButtons"
            :key="tab.id"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.id"
            :aria-controls="`activity-panel-${tab.id}`"
            :tabindex="activeTab === tab.id ? 0 : -1"
            :class="[
              'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
              activeTab === tab.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="selectTab(tab.id)"
            @keydown="handleTabKeydown($event, position)"
          >
            <component :is="tab.icon" class="size-3.5" aria-hidden="true" />
            {{ t(`${A}tabs.${tab.key}`) }}
          </button>
        </div>
      </div>

      <div
        v-for="tab in TABS"
        v-show="activeTab === tab.id"
        :id="`activity-panel-${tab.id}`"
        :key="tab.id"
        role="tabpanel"
        :aria-labelledby="`activity-tab-${tab.id}`"
      >
        <template v-if="visited.has(tab.id)">
          <ActivitySessionPatternsCard v-if="tab.id === 'sessions'" />
          <ActivityCompletionSpeedCard v-else-if="tab.id === 'speed'" />
          <ActivityGenreTimeCard v-else-if="tab.id === 'genres'" />
          <ActivityPaceCard v-else />
        </template>
      </div>
    </section>

    <ActivityDaySheet :day @close="handleCloseDay" />
  </div>
</template>
