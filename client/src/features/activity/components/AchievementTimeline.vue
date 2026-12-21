<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronRight } from '@lucide/vue'
import type { AchievementHint, AchievementItem } from '@bookorbit/types'
import { formatDate } from '@/i18n/formatters'
import AchievementMedal from '@/features/achievements/components/AchievementMedal.vue'
import { useMomentText } from '@/features/achievements/composables/useMomentText'
import { awardDateLabel, progressNumber, remainingCount } from '@/features/achievements/lib/achievement-format'
import { momentOf } from '@/features/achievements/lib/achievement-moments'
import { closestUnlocks, latestUnlocks } from '@/features/achievements/lib/achievement-showcase'
import { medalRarity } from '@/features/achievements/lib/medal-geometry'
import { RARITY_TEXT_CLASS } from '@/features/achievements/lib/rarity-classes'
import type { DisplayItem } from '@/features/achievements/types'
import { formatShortDay, toDayKey } from '@/features/statistics/shared/lib/format'
import { expectedUnlock } from '../lib/achievement-orbit'

/** What is on its way above the "now" line, and what has unlocked below it, newest first. */
const props = defineProps<{
  items: readonly AchievementItem[]
  displayItems: DisplayItem[]
  hints: ReadonlyMap<string, AchievementHint>
  inProgressCount: number
}>()
const emit = defineEmits<{ open: [key: string]; showInProgress: [] }>()

const COMING_LIMIT = 4
const PAGE = 15

const { t } = useI18n()
const { momentText } = useMomentText()
const historyShown = ref(PAGE)
const now = new Date()
const today = toDayKey(new Date(now.getTime() - now.getTimezoneOffset() * 60_000))

/** Furthest first, so the list counts down to the "now" line. */
const coming = computed(() =>
  closestUnlocks(props.displayItems, COMING_LIMIT, (item) => props.hints.get(item.key)?.kind === 'unavailable')
    .map((unlock) => {
      const hint = props.hints.get(unlock.item.key)
      const day = expectedUnlock(unlock, hint?.kind === 'reading_pace' ? hint.values.etaDays : null, today)
      return { ...unlock, day, left: remainingCount(unlock.current, unlock.threshold) }
    })
    .sort((a, b) => (b.day ?? '9999').localeCompare(a.day ?? '9999') || a.fraction - b.fraction),
)

const unlocked = computed(() => latestUnlocks([...props.items], props.items.length))
const history = computed(() =>
  unlocked.value.slice(0, historyShown.value).map((item) => {
    const moment = momentOf(item)
    return { item, rarity: medalRarity(item.rarity), date: awardDateLabel(item.awardedAt), note: moment ? momentText(moment) : item.description }
  }),
)

function openItem(item: AchievementItem) {
  emit('open', item.key)
}

function handleShowInProgress() {
  emit('showInProgress')
}

function handleShowMore() {
  historyShown.value += PAGE
}
</script>

<template>
  <div class="mx-auto w-full max-w-2xl">
    <section v-if="coming.length > 0" :aria-label="t('bookorbitpp.activity.timeline.coming')">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-lg font-semibold text-foreground">{{ t('bookorbitpp.activity.timeline.coming') }}</h2>
        <button
          type="button"
          class="inline-flex h-10 shrink-0 items-center gap-1 text-sm font-medium text-primary"
          data-testid="timeline-in-progress"
          @click="handleShowInProgress"
        >
          {{ t('bookorbitpp.activity.timeline.counting', { count: inProgressCount }) }}
          <ChevronRight :size="15" class="rtl:rotate-180" aria-hidden="true" />
        </button>
      </div>
      <ol class="mt-1">
        <li v-for="entry in coming" :key="entry.item.key">
          <button type="button" class="flex w-full items-center gap-3 rounded-lg py-2 text-start" @click="openItem(entry.item)">
            <span class="w-14 shrink-0 text-end text-xs text-muted-foreground tabular-nums">
              <template v-if="entry.day">{{ formatShortDay(entry.day) }}</template>
            </span>
            <AchievementMedal
              :rarity="medalRarity(entry.item.rarity)"
              :icon="entry.item.iconName"
              state="locked"
              :progress="entry.fraction"
              :size="44"
              class="shrink-0"
            />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-sm font-semibold text-foreground">{{ entry.item.name }}</span>
              <span class="block truncate text-xs text-muted-foreground">{{ entry.item.description }}</span>
              <span class="block text-xs text-muted-foreground tabular-nums">
                {{
                  t('bookorbitpp.activity.timeline.progress', {
                    left: progressNumber(entry.left),
                    current: progressNumber(entry.current),
                    threshold: progressNumber(entry.threshold),
                  })
                }}
              </span>
            </span>
          </button>
        </li>
      </ol>
      <p v-if="coming.some((entry) => entry.day)" class="ps-[4.25rem] pt-1 text-[11px] text-muted-foreground">
        {{ t('bookorbitpp.activity.timeline.estimate') }}
      </p>
    </section>

    <div class="my-4 flex items-center gap-3" role="separator">
      <span class="h-px flex-1 bg-primary/50" />
      <span class="text-[10.5px] font-semibold tracking-[0.1em] text-primary uppercase">
        {{ t('bookorbitpp.activity.timeline.now', { date: formatDate(now, { weekday: 'long', month: 'long', day: 'numeric' }) }) }}
      </span>
      <span class="h-px flex-1 bg-primary/50" />
    </div>

    <section :aria-label="t('bookorbitpp.activity.timeline.unlocked')">
      <p v-if="history.length === 0" class="py-8 text-center text-sm text-muted-foreground">{{ t('achievements.showcase.emptyBody') }}</p>
      <ol v-else>
        <li v-for="entry in history" :key="entry.item.key">
          <button type="button" class="flex w-full items-center gap-3 rounded-lg py-2 text-start" @click="openItem(entry.item)">
            <span class="w-14 shrink-0 text-end text-xs text-muted-foreground tabular-nums">{{ entry.date }}</span>
            <AchievementMedal :rarity="entry.rarity" :icon="entry.item.iconName" :size="44" class="shrink-0" />
            <span class="min-w-0 flex-1">
              <span class="flex items-baseline gap-2">
                <span class="truncate text-sm font-semibold text-foreground">{{ entry.item.name }}</span>
                <span class="shrink-0 text-[11px] font-semibold" :class="RARITY_TEXT_CLASS[entry.rarity]">{{
                  t(`achievements.rarity.${entry.rarity}`)
                }}</span>
              </span>
              <span class="line-clamp-2 text-xs text-muted-foreground">{{ entry.note }}</span>
            </span>
          </button>
        </li>
      </ol>
      <button
        v-if="history.length < unlocked.length"
        type="button"
        class="h-11 w-full text-sm font-medium text-primary"
        data-testid="timeline-more"
        @click="handleShowMore"
      >
        {{ t('bookorbitpp.activity.timeline.more') }}
      </button>
    </section>
  </div>
</template>
