<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2, ScanBarcode } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import ScanModeHeader from '../components/ScanModeHeader.vue'
import PhotoPicker from '../components/PhotoPicker.vue'
import ScanWorking from '../components/ScanWorking.vue'
import ScanFailureNotice from '../components/ScanFailureNotice.vue'
import MatchedBookRow from '../components/MatchedBookRow.vue'
import RequestBookButton from '../components/RequestBookButton.vue'
import LiveBarcodeCamera from '../components/LiveBarcodeCamera.vue'
import { useBarcodeLookup } from '../composables/useBarcodeLookup'
import { useScanCapabilities } from '../composables/useScanCapabilities'

const { t } = useI18n()
const { liveCamera } = useScanCapabilities()
const { phase, result, failure, identity, identifying, lookUp, lookUpTyped, scanPhoto, reset } = useBarcodeLookup()

const camera = ref<InstanceType<typeof LiveBarcodeCamera> | null>(null)
const typed = ref('')
const typedInvalid = ref(false)
let lastAttempt: (() => void) | null = null

function handleDetected(isbn: string): void {
  lastAttempt = () => void lookUp(isbn)
  void lookUp(isbn)
}

function handlePhoto(file: File): void {
  camera.value?.stop()
  lastAttempt = () => void scanPhoto(file)
  void scanPhoto(file)
}

function handleTypedInput(value: string | number): void {
  typed.value = String(value)
  typedInvalid.value = false
}

function handleTypedSubmit(event: Event): void {
  event.preventDefault()
  const raw = typed.value
  camera.value?.stop()
  typedInvalid.value = !lookUpTyped(raw)
  if (!typedInvalid.value) lastAttempt = () => void lookUpTyped(raw)
}

function handleRetry(): void {
  lastAttempt?.()
}

function handleScanAnother(): void {
  reset()
  typed.value = ''
  if (liveCamera) void camera.value?.start()
}
</script>

<template>
  <div class="w-full max-w-3xl pt-2 pb-6">
    <ScanModeHeader :title="t('bookorbitpp.cameraScan.hub.barcode.title')" :icon="ScanBarcode" :intro="t('bookorbitpp.cameraScan.barcode.intro')" />

    <div class="space-y-4">
      <LiveBarcodeCamera v-if="liveCamera" v-show="phase !== 'done'" ref="camera" auto-start @detected="handleDetected" />

      <div class="flex flex-col gap-3 sm:flex-row sm:items-end">
        <PhotoPicker :disabled="phase === 'working'" :take-label="t('bookorbitpp.cameraScan.barcode.photo')" @picked="handlePhoto" />
        <form class="flex min-w-0 flex-1 items-end gap-2" novalidate @submit="handleTypedSubmit">
          <div class="min-w-0 flex-1 space-y-1">
            <label for="camera-scan-isbn" class="text-xs font-semibold text-muted-foreground">{{
              t('bookorbitpp.cameraScan.barcode.typeLabel')
            }}</label>
            <Input
              id="camera-scan-isbn"
              :model-value="typed"
              inputmode="numeric"
              autocomplete="off"
              :aria-invalid="typedInvalid || undefined"
              aria-describedby="camera-scan-isbn-error"
              :placeholder="t('bookorbitpp.cameraScan.barcode.typePlaceholder')"
              @update:model-value="handleTypedInput"
            />
          </div>
          <Button type="submit" variant="outline" :disabled="phase === 'working' || typed.trim() === ''">{{
            t('bookorbitpp.cameraScan.barcode.lookUp')
          }}</Button>
        </form>
      </div>
      <p v-if="typedInvalid" id="camera-scan-isbn-error" class="text-sm text-destructive" role="alert">
        {{ t('bookorbitpp.cameraScan.barcode.invalid') }}
      </p>

      <ScanWorking v-if="phase === 'working'" :message="t('bookorbitpp.cameraScan.working.barcode')" />
      <ScanFailureNotice v-else-if="phase === 'failed' && failure" :failure="failure" retryable @retry="handleRetry" />

      <section v-else-if="phase === 'done' && result" class="space-y-3" aria-live="polite">
        <p class="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {{ t('bookorbitpp.cameraScan.barcode.isbn', { isbn: result.isbn }) }}
        </p>
        <template v-if="result.matches.length > 0">
          <h2 class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.cameraScan.barcode.owned') }}</h2>
          <ul class="space-y-2">
            <MatchedBookRow v-for="match in result.matches" :key="match.book.id" :match="match" />
          </ul>
        </template>
        <div v-else class="space-y-3 rounded-xl border border-border bg-card p-4">
          <p class="text-sm font-semibold text-foreground">{{ t('bookorbitpp.cameraScan.barcode.notOwned') }}</p>
          <p v-if="identifying" class="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 class="size-4 animate-spin" aria-hidden="true" />
            {{ t('bookorbitpp.cameraScan.barcode.identifying') }}
          </p>
          <p v-else-if="identity" class="text-sm text-foreground">
            <span class="font-medium">{{ identity.title }}</span>
            <span v-if="identity.author" class="text-muted-foreground">
              {{ t('bookorbitpp.cameraScan.shelf.byAuthor', { author: identity.author }) }}</span
            >
          </p>
          <RequestBookButton
            :title="identity?.title"
            :author="identity?.author"
            :isbn="result.isbn"
            :label="t('bookorbitpp.cameraScan.request.thisBook')"
          />
        </div>
        <Button type="button" variant="outline" class="max-sm:w-full" @click="handleScanAnother">{{
          t('bookorbitpp.cameraScan.barcode.scanAnother')
        }}</Button>
      </section>
    </div>
  </div>
</template>
