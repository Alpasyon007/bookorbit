<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookImage } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import ScanModeHeader from '../components/ScanModeHeader.vue'
import PhotoPicker from '../components/PhotoPicker.vue'
import ScanWorking from '../components/ScanWorking.vue'
import ScanFailureNotice from '../components/ScanFailureNotice.vue'
import MatchedBookRow from '../components/MatchedBookRow.vue'
import RequestBookButton from '../components/RequestBookButton.vue'
import { useCoverScan } from '../composables/useCoverScan'
import { useScanCapabilities } from '../composables/useScanCapabilities'

const { t } = useI18n()
const { load } = useScanCapabilities()
const { phase, result, failure, previewUrl, scan, reset } = useCoverScan()

let lastFile: File | null = null

const readAs = computed(() => {
  const read = result.value
  if (!read?.title) return null
  return read.author
    ? t('bookorbitpp.cameraScan.cover.readAsWithAuthor', { title: read.title, author: read.author })
    : t('bookorbitpp.cameraScan.cover.readAs', { title: read.title })
})
const nothingRead = computed(() => {
  const read = result.value
  return read !== null && read.matches.length === 0 && !read.title && !read.author && !read.isbn
})

function handlePicked(file: File): void {
  lastFile = file
  void scan(file)
}

function handleRetry(): void {
  if (lastFile) void scan(lastFile)
}

function handleReset(): void {
  reset()
}

onMounted(load)
</script>

<template>
  <div class="w-full max-w-3xl pt-2 pb-6">
    <ScanModeHeader :title="t('bookorbitpp.cameraScan.hub.cover.title')" :icon="BookImage" :intro="t('bookorbitpp.cameraScan.cover.intro')" />

    <div class="space-y-4">
      <PhotoPicker :disabled="phase === 'working'" @picked="handlePicked" />

      <img
        v-if="previewUrl"
        :src="previewUrl"
        :alt="t('bookorbitpp.cameraScan.photo.alt')"
        class="max-h-64 w-auto max-w-full rounded-xl border border-border object-contain"
      />

      <ScanWorking v-if="phase === 'working'" :message="t('bookorbitpp.cameraScan.working.cover')" cancellable @cancel="handleReset" />
      <ScanFailureNotice v-else-if="phase === 'failed' && failure" :failure="failure" :retryable="failure !== 'photoScansOff'" @retry="handleRetry" />

      <section v-else-if="phase === 'done' && result" class="space-y-3" aria-live="polite">
        <template v-if="result.matches.length > 0">
          <h2 class="text-sm font-semibold text-foreground">
            {{ t('bookorbitpp.cameraScan.cover.matchesHeading', { count: result.matches.length }) }}
          </h2>
          <ul class="space-y-2">
            <MatchedBookRow v-for="match in result.matches" :key="match.book.id" :match="match" />
          </ul>
        </template>

        <div v-else-if="nothingRead" class="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
          {{ t('bookorbitpp.cameraScan.cover.nothingRead') }}
        </div>

        <div v-else class="space-y-3 rounded-xl border border-border bg-card p-4">
          <p class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.cameraScan.cover.notFound') }}</p>
          <p v-if="readAs" class="text-sm text-muted-foreground">{{ readAs }}</p>
          <div class="flex flex-wrap gap-2">
            <RequestBookButton :title="result.title" :author="result.author" :isbn="result.isbn" />
            <Button size="sm" variant="outline" @click="handleReset">{{ t('bookorbitpp.cameraScan.photo.again') }}</Button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
