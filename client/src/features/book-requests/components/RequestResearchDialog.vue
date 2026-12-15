<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { TriangleAlert } from '@lucide/vue'
import type { RequestResearchPayload } from '@bookorbit/types'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { Select } from '@/components/ui/select'
import { useRequestResearch } from '../composables/useRequestResearch'
import { researchFloorChoices, researchOffersProfileBypass, researchPayload } from '../requestResearch'

/**
 * BookOrbit++: asks before the automatic search runs once more, and takes the two things that may
 * differ for that one pass: a lower score floor and whether the release profile applies. Neither is
 * stored. Until the server has said what the usual floor is, there is nothing to choose and the
 * search runs as the instance has it set.
 */
const props = withDefaults(
  defineProps<{
    open: boolean
    /** Rows being searched for, as the list counts them: a pair is one. */
    count: number
    busy?: boolean
    /** The media of the requests being searched for. Left out, any medium with a profile offers the bypass. */
    mediaKinds?: readonly string[]
  }>(),
  { busy: false },
)

const emit = defineEmits<{ confirm: [payload: RequestResearchPayload]; cancel: [] }>()

const { t } = useI18n()
const { options, loadOptions } = useRequestResearch()
const scoreId = useId()
const scoreHintId = useId()
const profileHintId = useId()

/** Null is the usual floor, which is also what every opening starts from. */
const chosenScore = ref<number | null>(null)
const ignoreProfile = ref(false)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    chosenScore.value = null
    ignoreProfile.value = false
    void loadOptions(true)
  },
  { immediate: true },
)

const choices = computed(() => (options.value ? researchFloorChoices(options.value.autoGrabMinScore, options.value.lowestMinScore) : []))
/** The options are read again on every opening, so a choice made against the old ones only stands while it is still on offer. */
const loweredScore = computed(() => {
  const chosen = chosenScore.value
  return chosen !== null && options.value !== null && chosen < options.value.autoGrabMinScore && choices.value.includes(chosen) ? chosen : null
})
const selectedScore = computed(() => loweredScore.value ?? options.value?.autoGrabMinScore ?? '')
const offersProfileBypass = computed(() => researchOffersProfileBypass(options.value, props.mediaKinds))

function choiceLabel(choice: number): string {
  return choice === options.value?.autoGrabMinScore ? t('bookRequests.research.minScoreUsual', { score: choice }) : String(choice)
}

function handleScore(value: string | number) {
  const score = Number(value)
  chosenScore.value = Number.isFinite(score) ? score : null
}

function handleConfirm() {
  emit('confirm', researchPayload(options.value, loweredScore.value, offersProfileBypass.value && ignoreProfile.value))
}

function handleCancel() {
  emit('cancel')
}
</script>

<template>
  <ConfirmDialog
    :open="open"
    :title="t('bookRequests.research.title', { count })"
    :description="t('bookRequests.research.description')"
    :confirm-label="t('bookRequests.research.confirm')"
    :cancel-label="t('bookRequests.confirm.goBack')"
    :busy="busy"
    :destructive="false"
    @confirm="handleConfirm"
    @cancel="handleCancel"
  >
    <div v-if="options" class="mt-4 grid gap-1.5">
      <label :for="scoreId" class="text-sm font-medium text-foreground">{{ t('bookRequests.research.minScoreLabel') }}</label>
      <Select
        :id="scoreId"
        :model-value="selectedScore"
        :disabled="busy"
        :aria-describedby="loweredScore !== null ? scoreHintId : undefined"
        @update:model-value="handleScore"
      >
        <option v-for="choice in choices" :key="choice" :value="choice">{{ choiceLabel(choice) }}</option>
      </Select>
      <p v-if="loweredScore !== null" :id="scoreHintId" role="status" class="flex items-start gap-1.5 text-xs text-muted-foreground">
        <TriangleAlert :size="14" class="mt-px shrink-0 text-warning" aria-hidden="true" />
        {{ t('bookRequests.research.lowerWarning') }}
      </p>
    </div>

    <div v-if="offersProfileBypass" class="mt-4">
      <label class="flex cursor-pointer items-start gap-2 text-sm text-foreground">
        <input
          v-model="ignoreProfile"
          type="checkbox"
          class="mt-0.5 size-4 shrink-0 rounded-xs border-border accent-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          :disabled="busy"
          :aria-describedby="profileHintId"
        />
        {{ t('bookRequests.research.ignoreProfile') }}
      </label>
      <p :id="profileHintId" class="mt-1 ps-6 text-xs text-muted-foreground">{{ t('bookRequests.research.ignoreProfileHint') }}</p>
    </div>
  </ConfirmDialog>
</template>
