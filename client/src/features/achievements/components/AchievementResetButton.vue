<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RotateCcw } from '@lucide/vue'
import { toast } from 'vue-sonner'
import type { UserSettings } from '@bookorbit/types'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { useAuth } from '@/features/auth/composables/useAuth'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useAchievementReset } from '../composables/useAchievementReset'
import { formatCountingFrom } from '../lib/achievement-reset'
import AchievementResetFields from './AchievementResetFields.vue'

const emit = defineEmits<{ reset: [] }>()

const { t } = useI18n()
const { user } = useAuth()
const { isDemoRestrictedAccount } = usePermissions()
const timeZone = computed(() => (user.value?.settings as UserSettings | undefined)?.timezone ?? 'UTC')
const { start, date, busy, today, canSubmit, prepare, submit } = useAchievementReset(timeZone)
const open = ref(false)
const R = 'settings.account.achievementReset.'

function handleOpen(): void {
  prepare()
  open.value = true
}

function handleCancel(): void {
  open.value = false
}

async function handleConfirm(): Promise<void> {
  try {
    const result = await submit()
    if (!result) return
    open.value = false
    toast.success(result.countingFrom ? t(`${R}done`, { date: formatCountingFrom(result.countingFrom) }) : t(`${R}doneNoDate`))
    emit('reset')
  } catch {
    toast.error(t(`${R}failed`))
  }
}
</script>

<template>
  <template v-if="!isDemoRestrictedAccount">
    <button
      type="button"
      class="flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-muted px-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/70"
      @click="handleOpen"
    >
      <RotateCcw class="size-3.5" aria-hidden="true" />
      <span class="max-sm:sr-only">{{ t('bookorbitpp.achievements.reset') }}</span>
    </button>

    <ConfirmDialog
      :open="open"
      :title="t(`${R}dialogTitle`)"
      :description="t(`${R}dialogDescription`)"
      :confirm-label="t(`${R}confirm`)"
      :busy="busy"
      :confirm-disabled="!canSubmit"
      @confirm="handleConfirm"
      @cancel="handleCancel"
    >
      <AchievementResetFields v-model:start="start" v-model:date="date" :today :busy />
    </ConfirmDialog>
  </template>
</template>
