<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2 } from '@lucide/vue'
import AchievementDetailSheet from '@/features/achievements/components/AchievementDetailSheet.vue'
import { useAchievementHints } from '@/features/achievements/composables/useAchievementHints'
import { useAchievements } from '@/features/achievements/composables/useAchievements'
import { groupAchievements } from '@/features/achievements/composables/useGroupedAchievements'
import { displayId, filterCounts } from '@/features/achievements/lib/achievement-display'
import { hintKeyOf } from '@/features/achievements/lib/achievement-hints'
import { displayIdOf, earnedInYear } from '../lib/achievement-orbit'
import AchievementOrbit from './AchievementOrbit.vue'
import AchievementTimeline from './AchievementTimeline.vue'

const emit = defineEmits<{ showInProgress: [] }>()

const { t } = useI18n()
const { categories, totalEarned, totalAvailable, loading, error, reload } = useAchievements()
const { hints, reload: reloadHints } = useAchievementHints()

const openId = ref<string | null>(null)
const items = computed(() => categories.value.flatMap((category) => category.achievements))
const displayItems = computed(() => categories.value.flatMap((category) => groupAchievements(category.achievements)))
const inProgress = computed(() => filterCounts(displayItems.value)['in-progress'])
const thisYear = computed(() => earnedInYear(categories.value, String(new Date().getFullYear())))

const openItem = computed(() => displayItems.value.find((item) => displayId(item) === openId.value) ?? null)
const openHint = computed(() => {
  const key = openItem.value ? hintKeyOf(openItem.value) : null
  return key ? (hints.value.get(key) ?? null) : null
})
const openCategory = computed(() => {
  const item = openItem.value
  if (!item) return ''
  const key = item.type === 'tiered' ? item.category : item.achievement.category
  return categories.value.find((category) => category.key === key)?.label ?? ''
})

function handleOpen(key: string) {
  openId.value = displayIdOf(displayItems.value, key)
}

function handleClose() {
  openId.value = null
}

function handleShowInProgress() {
  emit('showInProgress')
}

function handleRetry() {
  void Promise.all([reload(), reloadHints()])
}
</script>

<template>
  <div v-if="error" class="flex flex-col items-center gap-3 py-16" role="alert">
    <p class="text-sm text-muted-foreground">{{ t('achievements.loadFailed') }}</p>
    <button type="button" class="h-10 px-3 text-sm font-medium text-primary" @click="handleRetry">{{ t('achievements.tryAgain') }}</button>
  </div>
  <div v-else-if="loading && categories.length === 0" class="flex justify-center py-24" role="status" :aria-label="t('achievements.loading')">
    <Loader2 class="size-6 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden="true" />
  </div>
  <div v-else class="flex flex-col gap-6 pb-8">
    <div>
      <AchievementOrbit :categories="categories" :earned="totalEarned" :total="totalAvailable" @open="handleOpen" />
      <p class="mt-2 text-center text-sm text-muted-foreground">{{ t('bookorbitpp.activity.orbit.thisYear', { count: thisYear }) }}</p>
    </div>
    <AchievementTimeline
      :items="items"
      :display-items="displayItems"
      :hints="hints"
      :in-progress-count="inProgress"
      @open="handleOpen"
      @show-in-progress="handleShowInProgress"
    />
    <AchievementDetailSheet :item="openItem" :category-label="openCategory" :hint="openHint" @close="handleClose" />
  </div>
</template>
