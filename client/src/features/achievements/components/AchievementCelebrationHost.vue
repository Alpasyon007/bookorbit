<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useDocumentVisibility } from '@vueuse/core'
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { NotificationType, type UserSettings } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/composables/useAuth'
import { useNotifications } from '@/features/notifications/composables/useNotifications'
import { useAchievementCelebrations } from '../composables/useAchievementCelebrations'
import { useMomentText } from '../composables/useMomentText'
import { momentOf } from '../lib/achievement-moments'
import AchievementMedal from './AchievementMedal.vue'
import AchievementRarityChip from './AchievementRarityChip.vue'
import AchievementSparkles from './AchievementSparkles.vue'

/** The server awards in the same breath as it notifies; a short wait lets a burst of unlocks settle. */
const NOTIFICATION_SETTLE_MS = 1500

const { t } = useI18n()
const router = useRouter()
const { user } = useAuth()
const { notifications } = useNotifications()
const { momentText } = useMomentText()
const visibility = useDocumentVisibility()

const enabled = computed(() => !!user.value && (user.value.settings as UserSettings | undefined)?.achievementPreferences?.enabled !== false)
const { current, acknowledging, check, acknowledge } = useAchievementCelebrations(enabled)

const achievement = computed(() => current.value?.achievement ?? null)
const moment = computed(() => {
  const message = achievement.value ? momentOf(achievement.value) : null
  return message ? momentText(message) : null
})

const mountedAt = Date.now()
let settleTimer: ReturnType<typeof setTimeout> | null = null

function scheduleCheck(): void {
  if (settleTimer !== null) clearTimeout(settleTimer)
  settleTimer = setTimeout(() => {
    settleTimer = null
    void check(true)
  }, NOTIFICATION_SETTLE_MS)
}

watch(
  () => notifications.value[0],
  (item) => {
    if (item?.type !== NotificationType.AchievementUnlocked) return
    if (Date.parse(item.createdAt) < mountedAt - 60_000) return
    scheduleCheck()
  },
)

watch(visibility, (value) => {
  if (value === 'visible') void check()
})

watch(enabled, (value) => {
  if (value) void check(true)
})

onMounted(() => {
  void check(true)
})

onBeforeUnmount(() => {
  if (settleTimer !== null) clearTimeout(settleTimer)
})

async function handleDismiss(): Promise<void> {
  await acknowledge()
}

async function handleView(): Promise<void> {
  await acknowledge()
  void router.push({ name: 'achievements' })
}

function handleOpenChange(open: boolean): void {
  if (!open) void acknowledge()
}
</script>

<template>
  <DialogRoot :open="!!achievement" @update:open="handleOpenChange">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[70] bg-scrim" />
      <DialogContent
        v-if="achievement"
        aria-modal="true"
        class="celebration-pop fixed top-1/2 left-1/2 z-[70] flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-3 rounded-2xl border border-border bg-card px-6 pt-8 pb-6 text-center shadow-xl focus-visible:outline-none"
      >
        <p class="text-xs font-bold tracking-[0.14em] text-primary uppercase">{{ t('bookorbitpp.achievements.unlocked') }}</p>
        <span class="relative my-1 inline-flex">
          <AchievementSparkles :rarity="achievement.rarity" />
          <AchievementMedal :rarity="achievement.rarity" :icon="achievement.iconName" :size="120" sheen="intro" glow />
        </span>
        <AchievementRarityChip :rarity="achievement.rarity" />
        <DialogTitle class="text-xl font-bold text-balance text-foreground">{{ achievement.name }}</DialogTitle>
        <DialogDescription class="text-sm text-muted-foreground">{{ achievement.description }}</DialogDescription>
        <p v-if="moment" class="text-xs text-muted-foreground">{{ moment }}</p>
        <div class="mt-3 flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-center">
          <Button variant="outline" :disabled="acknowledging" @click="handleView">{{ t('bookorbitpp.achievements.view') }}</Button>
          <Button :disabled="acknowledging" @click="handleDismiss">{{ t('bookorbitpp.achievements.dismiss') }}</Button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.celebration-pop {
  animation: celebration-pop 420ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
}

@keyframes celebration-pop {
  from {
    opacity: 0;
    scale: 0.86;
  }
  to {
    opacity: 1;
    scale: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .celebration-pop {
    animation: none;
  }
}
</style>
