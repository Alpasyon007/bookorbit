<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ReleaseCandidateItem, ReleaseScoreReason } from '@bookorbit/types'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'

/**
 * BookOrbit++: the second look before a hand-picked release that scores below the automatic floor
 * is sent. It shows what the score was made of, because that is what tells a good release with a
 * badly written name from the wrong book. Open for as long as it is handed a release.
 */
const props = defineProps<{
  release: ReleaseCandidateItem | null
  /** The floor the automatic search applies. Only ever null while the dialog is shut. */
  floor: number | null
}>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()

const { t } = useI18n()

const description = computed(() =>
  props.release && props.floor !== null ? t('bookRequests.releases.lowScore.description', { score: props.release.score, floor: props.floor }) : '',
)

/** The picker's own wording and its own `detail` parameter, so one release reads the same in both places. */
function reasonText(reason: ReleaseScoreReason): string {
  return t(`bookRequests.releases.reasons.${reason.code}`, { detail: reason.detail ?? '' })
}

function reasonPoints(points: number): string {
  return points > 0 ? `+${points}` : String(points)
}

function pointsClass(points: number): string {
  if (points > 0) return 'text-success'
  return points < 0 ? 'text-destructive' : 'text-muted-foreground'
}

function handleConfirm() {
  emit('confirm')
}

function handleCancel() {
  emit('cancel')
}
</script>

<template>
  <ConfirmDialog
    :open="release !== null"
    :title="t('bookRequests.releases.lowScore.title')"
    :description="description"
    :confirm-label="t('bookRequests.releases.lowScore.confirm')"
    :cancel-label="t('bookRequests.releases.lowScore.cancel')"
    @confirm="handleConfirm"
    @cancel="handleCancel"
  >
    <!-- Bounded and scrollable: the dialog is centred with no height limit, and a long breakdown would push its buttons off a short screen. -->
    <div v-if="release" class="mt-3 max-h-[40dvh] overflow-y-auto">
      <p class="text-sm font-medium [overflow-wrap:anywhere] text-foreground">{{ release.title }}</p>
      <template v-if="release.reasons.length">
        <p class="mt-3 text-[13px] font-medium text-foreground">{{ t('bookRequests.releases.scoreBreakdown') }}</p>
        <ul class="mt-1.5 grid gap-1 text-[13px] text-foreground" :aria-label="t('bookRequests.releases.scoreBreakdown')">
          <li v-for="reason in release.reasons" :key="reason.code" class="flex items-baseline justify-between gap-3">
            <span class="min-w-0 [overflow-wrap:anywhere]">{{ reasonText(reason) }}</span>
            <b class="shrink-0 font-semibold tabular-nums" :class="pointsClass(reason.points)">{{ reasonPoints(reason.points) }}</b>
          </li>
        </ul>
      </template>
    </div>
  </ConfirmDialog>
</template>
