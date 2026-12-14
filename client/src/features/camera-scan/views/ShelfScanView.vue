<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { LibraryBig } from '@lucide/vue'
import type { VisionScanBook } from '@bookorbit/types'
import ScanModeHeader from '../components/ScanModeHeader.vue'
import PhotoPicker from '../components/PhotoPicker.vue'
import ScanWorking from '../components/ScanWorking.vue'
import ScanFailureNotice from '../components/ScanFailureNotice.vue'
import ShelfPhotoOverlay from '../components/ShelfPhotoOverlay.vue'
import MatchedBookRow from '../components/MatchedBookRow.vue'
import MissingBookRow from '../components/MissingBookRow.vue'
import { useShelfScan } from '../composables/useShelfScan'
import { useScanCapabilities } from '../composables/useScanCapabilities'

const { t } = useI18n()
const { photoScansOff, load } = useScanCapabilities()
const { phase, failure, previewUrl, books, owned, missing, scan, reset } = useShelfScan()

let lastFile: File | null = null

/** Each book keeps its place in the photo's reading order, which is the number on its marker. */
const numbers = computed(() => new Map(books.value.map((book, index) => [book.id, index + 1])))

function numberOf(book: VisionScanBook): number | undefined {
  return numbers.value.get(book.id)
}

function handlePicked(file: File): void {
  lastFile = file
  void scan(file)
}

function handleRetry(): void {
  if (lastFile) void scan(lastFile)
}

function handleCancel(): void {
  reset()
}

onMounted(load)
</script>

<template>
  <div class="w-full max-w-3xl pt-2 pb-6">
    <ScanModeHeader :title="t('bookorbitpp.cameraScan.hub.shelf.title')" :icon="LibraryBig" :intro="t('bookorbitpp.cameraScan.shelf.intro')" />

    <ScanFailureNotice v-if="photoScansOff" failure="photoScansOff" />

    <div v-else class="space-y-4">
      <PhotoPicker :disabled="phase === 'working'" @picked="handlePicked" />

      <ShelfPhotoOverlay v-if="previewUrl" :src="previewUrl" :books="books" />

      <ScanWorking v-if="phase === 'working'" :message="t('bookorbitpp.cameraScan.working.shelf')" cancellable @cancel="handleCancel" />
      <ScanFailureNotice v-else-if="phase === 'failed' && failure" :failure="failure" :retryable="failure !== 'photoScansOff'" @retry="handleRetry" />

      <template v-else-if="phase === 'done'">
        <p v-if="books.length === 0" class="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
          {{ t('bookorbitpp.cameraScan.shelf.none') }}
        </p>

        <template v-else>
          <p class="text-sm text-muted-foreground" aria-live="polite">
            {{ t('bookorbitpp.cameraScan.shelf.summary', { owned: owned.length, missing: missing.length }) }}
          </p>

          <section v-if="missing.length > 0" class="space-y-2">
            <h2 class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.cameraScan.shelf.missingHeading') }}</h2>
            <ul class="space-y-2">
              <MissingBookRow v-for="book in missing" :key="book.id" :title="book.title" :author="book.author" :number="numberOf(book)" />
            </ul>
          </section>

          <section v-if="owned.length > 0" class="space-y-2">
            <h2 class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.cameraScan.shelf.ownedHeading') }}</h2>
            <ul class="space-y-2">
              <template v-for="book in owned" :key="book.id">
                <MatchedBookRow v-if="book.matches[0]" :match="book.matches[0]" :number="numberOf(book)" />
              </template>
            </ul>
          </section>
        </template>
      </template>
    </div>
  </div>
</template>
