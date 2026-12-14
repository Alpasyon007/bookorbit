<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, LoaderCircle } from '@lucide/vue'
import { BOOK_JOURNAL_BODY_MAX_LENGTH, BOOK_JOURNAL_CHAPTER_TITLE_MAX_LENGTH, BOOK_JOURNAL_QUOTE_MAX_LENGTH } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/i18n/formatters'
import type { JournalDraft } from '../composables/useBookJournal'

const props = withDefaults(
  defineProps<{
    initial?: JournalDraft | null
    submitLabel: string
    busy?: boolean
    /** An edit form can be dismissed; the always-open create form cannot. */
    cancellable?: boolean
    idPrefix: string
  }>(),
  { initial: null, busy: false, cancellable: false },
)

const emit = defineEmits<{ submit: [draft: JournalDraft]; cancel: [] }>()

const { t } = useI18n()

const body = ref('')
const quote = ref('')
const chapterTitle = ref('')
const position = ref('')
const showMore = ref(false)

function reset() {
  body.value = props.initial?.body ?? ''
  quote.value = props.initial?.quote ?? ''
  chapterTitle.value = props.initial?.chapterTitle ?? ''
  position.value = props.initial?.positionPercent != null ? String(props.initial.positionPercent) : ''
  showMore.value = Boolean(quote.value || chapterTitle.value || position.value)
}

watch(() => props.initial, reset, { immediate: true })

const trimmedBody = computed(() => body.value.trim())
const parsedPosition = computed<number | null | 'invalid'>(() => {
  const text = position.value.trim()
  if (text === '') return null
  const value = Number(text.replace(',', '.'))
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : 'invalid'
})
const positionInvalid = computed(() => parsedPosition.value === 'invalid')
const canSubmit = computed(
  () => trimmedBody.value !== '' && trimmedBody.value.length <= BOOK_JOURNAL_BODY_MAX_LENGTH && !positionInvalid.value && !props.busy,
)
const counter = computed(() =>
  t('bookorbitpp.notebook.journal.counter', { count: formatNumber(body.value.length), max: formatNumber(BOOK_JOURNAL_BODY_MAX_LENGTH) }),
)

function handleToggleMore() {
  showMore.value = !showMore.value
}

function handleSubmit() {
  if (!canSubmit.value) return
  const positionPercent = parsedPosition.value === 'invalid' ? null : parsedPosition.value
  emit('submit', { body: trimmedBody.value, quote: quote.value, chapterTitle: chapterTitle.value, positionPercent })
}

function handleCancel() {
  reset()
  emit('cancel')
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    handleSubmit()
  } else if (event.key === 'Escape' && props.cancellable) {
    handleCancel()
  }
}

defineExpose({ reset })
</script>

<template>
  <form class="flex flex-col gap-2" @submit.prevent="handleSubmit" @keydown="handleKeydown">
    <label :for="`${idPrefix}-body`" class="sr-only">{{ t('bookorbitpp.notebook.journal.bodyLabel') }}</label>
    <textarea
      :id="`${idPrefix}-body`"
      v-model="body"
      rows="3"
      :maxlength="BOOK_JOURNAL_BODY_MAX_LENGTH"
      :placeholder="t('bookorbitpp.notebook.journal.placeholder')"
      class="min-h-[84px] w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
      data-testid="journal-body"
    />

    <button
      type="button"
      class="inline-flex h-7 w-fit items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
      :aria-expanded="showMore"
      @click="handleToggleMore"
    >
      <ChevronDown :size="13" class="transition-transform" :class="showMore ? 'rotate-180' : ''" />
      {{ t('bookorbitpp.notebook.journal.more') }}
    </button>

    <div v-if="showMore" class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_7rem]">
      <label class="flex flex-col gap-1 text-xs text-muted-foreground sm:col-span-2">
        {{ t('bookorbitpp.notebook.journal.quote') }}
        <textarea
          v-model="quote"
          rows="2"
          :maxlength="BOOK_JOURNAL_QUOTE_MAX_LENGTH"
          class="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm italic text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          data-testid="journal-quote"
        />
      </label>
      <label class="flex flex-col gap-1 text-xs text-muted-foreground">
        {{ t('bookorbitpp.notebook.journal.chapter') }}
        <input
          v-model="chapterTitle"
          type="text"
          :maxlength="BOOK_JOURNAL_CHAPTER_TITLE_MAX_LENGTH"
          class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </label>
      <label class="flex flex-col gap-1 text-xs text-muted-foreground">
        {{ t('bookorbitpp.notebook.journal.position') }}
        <input
          v-model="position"
          type="text"
          inputmode="decimal"
          :aria-invalid="positionInvalid"
          class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:border-destructive"
          data-testid="journal-position"
        />
      </label>
      <p v-if="positionInvalid" class="text-xs text-destructive sm:col-span-2">{{ t('bookorbitpp.notebook.journal.positionInvalid') }}</p>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <span class="text-[11px] tabular-nums text-muted-foreground">{{ counter }}</span>
      <span class="hidden text-[11px] text-muted-foreground sm:inline">{{ t('bookorbitpp.notebook.journal.shortcut') }}</span>
      <div class="ml-auto flex gap-2">
        <Button v-if="cancellable" type="button" variant="outline" size="sm" :disabled="busy" @click="handleCancel">{{ t('common.cancel') }}</Button>
        <Button type="submit" size="sm" :disabled="!canSubmit" data-testid="journal-submit">
          <LoaderCircle v-if="busy" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {{ submitLabel }}
        </Button>
      </div>
    </div>
  </form>
</template>
