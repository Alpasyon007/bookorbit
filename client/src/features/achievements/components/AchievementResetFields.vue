<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AchievementResetStart } from '../composables/useAchievementReset'

defineProps<{
  today: string
  busy: boolean
}>()

const start = defineModel<AchievementResetStart>('start', { required: true })
const date = defineModel<string>('date', { required: true })

const { t } = useI18n()
const name = useId()
const dateId = useId()
const R = 'settings.account.achievementReset.'
</script>

<template>
  <fieldset class="mt-4 space-y-2" :disabled="busy">
    <legend class="mb-2 text-sm font-medium text-foreground">{{ t(`${R}startLegend`) }}</legend>
    <label
      class="flex cursor-pointer items-start gap-2.5 rounded-md border p-3 transition-colors focus-within:ring-2 focus-within:ring-ring"
      :class="start === 'tomorrow' ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/40'"
    >
      <input v-model="start" type="radio" :name value="tomorrow" class="mt-0.5 size-4 shrink-0 accent-primary" />
      <span class="min-w-0">
        <span class="block text-sm font-medium text-foreground">{{ t(`${R}startTomorrow`) }}</span>
        <span class="block text-xs text-muted-foreground">{{ t(`${R}startTomorrowHint`) }}</span>
      </span>
    </label>
    <label
      class="flex cursor-pointer items-start gap-2.5 rounded-md border p-3 transition-colors focus-within:ring-2 focus-within:ring-ring"
      :class="start === 'date' ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/40'"
    >
      <input v-model="start" type="radio" :name value="date" class="mt-0.5 size-4 shrink-0 accent-primary" />
      <span class="min-w-0">
        <span class="block text-sm font-medium text-foreground">{{ t(`${R}startDate`) }}</span>
        <span class="block text-xs text-muted-foreground">{{ t(`${R}startDateHint`) }}</span>
      </span>
    </label>
    <div v-if="start === 'date'" class="space-y-1.5 pt-1">
      <label :for="dateId" class="text-xs font-medium text-foreground">{{ t(`${R}dateLabel`) }}</label>
      <input :id="dateId" v-model="date" type="date" :max="today" required class="input-field h-9 w-full" />
    </div>
  </fieldset>
</template>
