<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { BookOpen, ScanText, TriangleAlert } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import BookCoverImage from '@/features/book/components/BookCoverImage.vue'
import { formatList, formatPercent } from '@/i18n/formatters'
import ScanModeHeader from '../components/ScanModeHeader.vue'
import PhotoPicker from '../components/PhotoPicker.vue'
import ScanWorking from '../components/ScanWorking.vue'
import ScanFailureNotice from '../components/ScanFailureNotice.vue'
import PageBookPicker from '../components/PageBookPicker.vue'
import { usePageLocate } from '../composables/usePageLocate'
import { useScanCapabilities } from '../composables/useScanCapabilities'
import type { PageBook } from '../lib/pageBook'

/** Below this share of the page found at one place, the excerpt deserves a second look. */
const LOW_CONFIDENCE = 0.5

const { t } = useI18n()
const route = useRoute()
const { deviceReadsText } = useScanCapabilities()
const {
  book,
  text,
  enoughText,
  bookLoadPhase,
  bookLoadFailure,
  readingPhase,
  readingFailure,
  locatePhase,
  locateFailure,
  match,
  readerRoute,
  previewUrl,
  chooseBook,
  loadBook,
  readPhoto,
  locate,
  startOver,
} = usePageLocate()

let lastPhoto: File | null = null

const bookAuthors = computed(() => formatList(book.value?.authors ?? []))
const nothingRead = computed(() => readingPhase.value === 'done' && text.value.trim() === '')
const showTooShort = computed(() => text.value.trim() !== '' && !enoughText.value)
const lowConfidence = computed(() => (match.value?.confidence ?? 1) < LOW_CONFIDENCE)
const textHint = computed(() => (deviceReadsText ? t('bookorbitpp.cameraScan.page.textHint') : t('bookorbitpp.cameraScan.page.typeHint')))

function requestedBookId(): number | null {
  const raw = Array.isArray(route.query.bookId) ? route.query.bookId[0] : route.query.bookId
  const id = Number(raw)
  return Number.isInteger(id) && id > 0 ? id : null
}

function handlePickBook(next: PageBook): void {
  chooseBook(next)
}

function handleChangeBook(): void {
  startOver()
  chooseBook(null)
}

function handlePhoto(file: File): void {
  lastPhoto = file
  void readPhoto(file)
}

function handleRetryPhoto(): void {
  if (lastPhoto) void readPhoto(lastPhoto)
}

function handleLocate(): void {
  void locate()
}

function handleStartOver(): void {
  startOver()
}

function handleRetryBook(): void {
  const id = requestedBookId()
  if (id) void loadBook(id)
}

onMounted(() => {
  const id = requestedBookId()
  if (id) void loadBook(id)
})
</script>

<template>
  <div class="w-full max-w-3xl pt-2 pb-6">
    <ScanModeHeader :title="t('bookorbitpp.cameraScan.hub.page.title')" :icon="ScanText" :intro="t('bookorbitpp.cameraScan.page.intro')" />

    <template v-if="!book">
      <ScanWorking v-if="bookLoadPhase === 'working'" :message="t('bookorbitpp.cameraScan.page.loadingBook')" />
      <div v-else class="space-y-4">
        <ScanFailureNotice v-if="bookLoadPhase === 'failed' && bookLoadFailure" :failure="bookLoadFailure" retryable @retry="handleRetryBook" />
        <PageBookPicker @pick="handlePickBook" />
      </div>
    </template>

    <div v-else class="space-y-4">
      <div class="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
        <span class="h-14 w-10 shrink-0 overflow-hidden rounded-md bg-muted">
          <BookCoverImage v-if="book.hasCover" :book-id="book.bookId" :version="book.coverVersion" class="size-full object-cover" />
        </span>
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-semibold text-foreground">{{ book.title ?? t('bookorbitpp.cameraScan.match.untitled') }}</p>
          <p v-if="bookAuthors" class="truncate text-xs text-muted-foreground">{{ bookAuthors }}</p>
        </div>
        <Button type="button" size="sm" variant="ghost" @click="handleChangeBook">{{ t('bookorbitpp.cameraScan.page.changeBook') }}</Button>
      </div>

      <div v-if="deviceReadsText" class="space-y-3">
        <PhotoPicker :disabled="readingPhase === 'working'" :take-label="t('bookorbitpp.cameraScan.page.takePhoto')" @picked="handlePhoto" />
        <img
          v-if="previewUrl"
          :src="previewUrl"
          :alt="t('bookorbitpp.cameraScan.photo.alt')"
          class="max-h-48 w-auto max-w-full rounded-xl border border-border object-contain"
        />
        <ScanWorking v-if="readingPhase === 'working'" :message="t('bookorbitpp.cameraScan.working.page')" />
        <ScanFailureNotice v-else-if="readingPhase === 'failed' && readingFailure" :failure="readingFailure" retryable @retry="handleRetryPhoto" />
        <p v-else-if="nothingRead" class="text-sm text-muted-foreground">{{ t('bookorbitpp.cameraScan.page.nothingRead') }}</p>
      </div>

      <div class="space-y-1.5">
        <label for="camera-scan-page-text" class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.cameraScan.page.textLabel') }}</label>
        <p id="camera-scan-page-text-hint" class="text-xs text-muted-foreground">{{ textHint }}</p>
        <Textarea id="camera-scan-page-text" v-model="text" rows="6" aria-describedby="camera-scan-page-text-hint" />
        <p v-if="showTooShort" class="text-xs text-muted-foreground">{{ t('bookorbitpp.cameraScan.page.tooShort') }}</p>
      </div>

      <Button type="button" :disabled="!enoughText || locatePhase === 'working'" class="max-sm:w-full" @click="handleLocate">
        {{ t('bookorbitpp.cameraScan.page.locate') }}
      </Button>

      <ScanWorking v-if="locatePhase === 'working'" :message="t('bookorbitpp.cameraScan.working.locate')" />
      <ScanFailureNotice v-else-if="locatePhase === 'failed' && locateFailure" :failure="locateFailure" retryable @retry="handleLocate" />

      <section
        v-else-if="locatePhase === 'done' && match && readerRoute"
        class="space-y-3 rounded-xl border border-primary/30 bg-card p-4"
        aria-live="polite"
      >
        <h2 class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.cameraScan.page.found') }}</h2>
        <blockquote class="border-s-2 border-primary/40 ps-3 font-serif text-sm leading-6 text-foreground">{{ match.excerpt }}</blockquote>
        <p class="text-xs text-muted-foreground">{{ t('bookorbitpp.cameraScan.page.confidence', { percent: formatPercent(match.confidence) }) }}</p>
        <p v-if="lowConfidence" class="flex items-start gap-2 text-xs text-foreground">
          <TriangleAlert class="mt-px size-4 shrink-0 text-warning" aria-hidden="true" />
          {{ t('bookorbitpp.cameraScan.page.lowConfidence') }}
        </p>
        <div class="flex flex-wrap gap-2">
          <Button as-child class="max-sm:flex-1">
            <RouterLink :to="readerRoute">
              <BookOpen aria-hidden="true" />
              {{ t('bookorbitpp.cameraScan.page.open') }}
            </RouterLink>
          </Button>
          <Button type="button" variant="outline" class="max-sm:flex-1" @click="handleStartOver">{{
            t('bookorbitpp.cameraScan.page.tryAgain')
          }}</Button>
        </div>
      </section>

      <p v-else-if="locatePhase === 'done'" class="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground" aria-live="polite">
        {{ t('bookorbitpp.cameraScan.page.notFound') }}
      </p>
    </div>
  </div>
</template>
