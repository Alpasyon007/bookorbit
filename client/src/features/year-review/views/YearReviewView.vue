<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { UserSettings } from '@bookorbit/types'
import { useAuth } from '@/features/auth/composables/useAuth'
import { dateKeyInTimeZone } from '@/features/achievements/lib/achievement-reset'
import { useReviewYears, useYearReview } from '../composables/useYearReview'
import { defaultReviewYear, parseYearParam, reviewYearOptions } from '../lib/year-review-years'
import { YEAR_REVIEW_ROUTE_NAME } from '../route-names'
import YearReviewStory from '../components/YearReviewStory.vue'

const route = useRoute()
const router = useRouter()
const { user } = useAuth()

const timeZone = computed(() => (user.value?.settings as UserSettings | undefined)?.timezone ?? 'UTC')
const today = computed(() => dateKeyInTimeZone(new Date(), timeZone.value))
const currentYear = computed(() => Number(today.value.slice(0, 4)))
const year = computed(() => parseYearParam(route.params.year, currentYear.value) ?? defaultReviewYear(today.value))

const { review, status, reload } = useYearReview(year)
const { years: knownYears } = useReviewYears(currentYear)
const years = computed(() => reviewYearOptions(currentYear.value, knownYears.value, year.value))

function handleChangeYear(next: number): void {
  void router.replace({ name: YEAR_REVIEW_ROUTE_NAME, params: { year: String(next) } })
}

function handleClose(): void {
  if (typeof window.history.state?.back === 'string') router.back()
  else void router.push({ name: 'dashboard' })
}

function handleRetry(): void {
  void reload()
}
</script>

<template>
  <Teleport to="body">
    <YearReviewStory :year :years :review :status @close="handleClose" @change-year="handleChangeYear" @retry="handleRetry" />
  </Teleport>
</template>
