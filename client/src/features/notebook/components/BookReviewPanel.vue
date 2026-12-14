<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { LoaderCircle, Lock, PenLine } from '@lucide/vue'
import { toast } from 'vue-sonner'
import type { BookDetail } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/i18n/formatters'
import { relativeTimestamp } from '@/lib/relative-time'
import PersonalRatingStars from '@/features/book/components/PersonalRatingStars.vue'
import { PERSONAL_NOTE_MAX_LENGTH, usePersonalNote } from '@/features/book/composables/usePersonalNote'
import { savePersonalRating } from '@/features/book/lib/personal-rating'

const props = defineProps<{ book: BookDetail }>()
const emit = defineEmits<{ saved: [book: BookDetail] }>()

const { t } = useI18n()
const note = usePersonalNote(toRef(props, 'book'))

const rating = ref<number | null>(null)
const savingRating = ref(false)

const ratingLocked = computed(() => props.book.lockedFields.includes('rating'))
const updated = computed(() => (props.book.personalNoteUpdatedAt ? relativeTimestamp(props.book.personalNoteUpdatedAt) : null))
const counter = computed(() =>
  t('bookorbitpp.notebook.journal.counter', { count: formatNumber(note.charCount.value), max: formatNumber(PERSONAL_NOTE_MAX_LENGTH) }),
)

watch(
  () => [props.book.id, props.book.ratingExact, props.book.rating] as const,
  () => {
    rating.value = props.book.ratingExact ?? props.book.rating
  },
  { immediate: true },
)

async function handleRate(next: number | null) {
  if (ratingLocked.value || savingRating.value) return
  const bookId = props.book.id
  const previous = rating.value
  rating.value = next
  savingRating.value = true
  try {
    const saved = await savePersonalRating(bookId, next)
    if (props.book.id !== bookId) return
    emit('saved', saved)
    toast.success(t('bookorbitpp.notebook.reviewCard.ratingSaved'))
  } catch {
    rating.value = previous
    toast.error(t('bookorbitpp.notebook.reviewCard.ratingFailed'))
  } finally {
    savingRating.value = false
  }
}

function handleStartEdit() {
  note.startEdit()
}

function handleCancelEdit() {
  note.cancelEdit()
}

async function handleSave() {
  const saved = await note.save()
  if (saved) {
    emit('saved', saved)
    toast.success(t('bookorbitpp.notebook.reviewCard.saved'))
  } else if (note.error.value) {
    toast.error(t('bookorbitpp.notebook.reviewCard.saveFailed'))
  }
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-5" data-testid="book-review">
    <div>
      <h2 class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.notebook.reviewCard.rating') }}</h2>
      <div class="mt-1.5 flex flex-wrap items-center gap-2">
        <PersonalRatingStars :rating="rating" :interactive="!ratingLocked" :disabled="ratingLocked || savingRating" :size="20" @rate="handleRate" />
        <span v-if="rating !== null" class="text-sm tabular-nums text-muted-foreground">{{ formatNumber(rating) }} / 5</span>
        <span v-if="ratingLocked" class="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Lock :size="12" aria-hidden="true" />
          {{ t('bookorbitpp.notebook.reviewCard.ratingLocked') }}
        </span>
      </div>
    </div>

    <div class="border-t border-border pt-4">
      <div class="flex items-center gap-2">
        <h2 class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.notebook.reviewCard.heading') }}</h2>
        <span v-if="updated && !note.editing.value" class="text-[11px] text-muted-foreground">{{
          t('bookorbitpp.notebook.reviewCard.updated', { when: updated })
        }}</span>
        <Button v-if="!note.editing.value" variant="outline" size="sm" class="ml-auto gap-1.5" data-testid="review-edit" @click="handleStartEdit">
          <PenLine :size="13" />
          {{ note.hasNote.value ? t('bookorbitpp.notebook.reviewCard.edit') : t('bookorbitpp.notebook.reviewCard.write') }}
        </Button>
      </div>

      <template v-if="note.editing.value">
        <label for="notebook-review-body" class="sr-only">{{ t('bookorbitpp.notebook.reviewCard.heading') }}</label>
        <textarea
          id="notebook-review-body"
          v-model="note.draft.value"
          rows="6"
          :maxlength="PERSONAL_NOTE_MAX_LENGTH"
          :placeholder="t('bookorbitpp.notebook.reviewCard.placeholder')"
          class="mt-2 min-h-[140px] w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          data-testid="review-body"
        />
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <span class="text-[11px] tabular-nums text-muted-foreground">{{ counter }}</span>
          <div class="ml-auto flex gap-2">
            <Button variant="outline" size="sm" :disabled="note.saving.value" @click="handleCancelEdit">{{ t('common.cancel') }}</Button>
            <Button size="sm" :disabled="!note.canSave.value" data-testid="review-save" @click="handleSave">
              <LoaderCircle v-if="note.saving.value" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
              {{ t('common.save') }}
            </Button>
          </div>
        </div>
      </template>
      <p v-else-if="note.hasNote.value" class="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-foreground">{{ note.preview.value }}</p>
      <p v-else class="mt-2 text-sm text-muted-foreground">{{ t('bookorbitpp.notebook.reviewCard.empty') }}</p>
    </div>
  </section>
</template>
