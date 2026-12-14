import { computed, ref } from 'vue'
import { fetchPhotoScansEnabled } from '../api/cameraScanApi'
import { canRecognizeText } from '../lib/textRecognition'

/** Null until app-info answers, and when it could not: the server then says for itself whether scans are off. */
const photoScansEnabled = ref<boolean | null>(null)
let pending: Promise<void> | null = null

/** What this server and this device can do, so a screen offers only what will work. */
export function useScanCapabilities() {
  function load(): Promise<void> {
    if (photoScansEnabled.value !== null) return Promise.resolve()
    pending ??= fetchPhotoScansEnabled()
      .then((enabled) => {
        photoScansEnabled.value = enabled
      })
      .catch(() => {})
      .finally(() => {
        pending = null
      })
    return pending
  }

  return {
    /** Explicitly off, as opposed to not known yet. */
    photoScansOff: computed(() => photoScansEnabled.value === false),
    deviceReadsText: canRecognizeText(),
    liveCamera: typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function',
    load,
  }
}

/** For specs: forget what app-info said. */
export function resetScanCapabilities(): void {
  photoScansEnabled.value = null
  pending = null
}
