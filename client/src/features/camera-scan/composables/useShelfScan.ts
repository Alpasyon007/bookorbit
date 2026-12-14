import { computed } from 'vue'
import type { VisionScanBook } from '@bookorbit/types'
import { visionScan } from '../api/cameraScanApi'
import { drawPhoto, encodeJpeg, PHOTO_LONG_EDGE } from '../lib/photo'
import { usePhotoPreview, useScanJob } from './useScanJob'

/** A shelf photo read by the server's AI model, split into the books the reader owns and the rest. */
export function useShelfScan() {
  const job = useScanJob<VisionScanBook[]>()
  const preview = usePhotoPreview()

  const books = computed(() => job.result.value ?? [])
  const owned = computed(() => books.value.filter((book) => book.matches.length > 0))
  const missing = computed(() => books.value.filter((book) => book.matches.length === 0))

  function scan(file: Blob): Promise<VisionScanBook[] | null> {
    return job.run(async (signal) => {
      const canvas = await drawPhoto(file, PHOTO_LONG_EDGE.shelf)
      const photo = await encodeJpeg(canvas)
      preview.show(photo.blob)
      const response = await visionScan({ kind: 'shelf', image: photo.base64 }, signal)
      return response.books
    })
  }

  function reset(): void {
    job.reset()
    preview.clear()
  }

  return { phase: job.phase, failure: job.failure, previewUrl: preview.url, books, owned, missing, scan, reset }
}
