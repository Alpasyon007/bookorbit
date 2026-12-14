import type { VisualMatch } from '@bookorbit/types'
import { ScanError, visionScan, visualMatch } from '../api/cameraScanApi'
import { findIsbn } from '../lib/barcode'
import { drawPhoto, encodeJpeg, PHOTO_LONG_EDGE } from '../lib/photo'
import { matchLines, recognizeText } from '../lib/textRecognition'
import { usePhotoPreview, useScanJob } from './useScanJob'
import { useScanCapabilities } from './useScanCapabilities'

export interface CoverScanResult {
  /** Library books the photo could show, best first. Empty when the library does not have it. */
  matches: VisualMatch[]
  /** What the photo says the book is, to fill in a request when nothing matched. */
  title: string | null
  author: string | null
  isbn: string | null
}

/**
 * A cover photo to the library books it shows. What the device reads by itself goes first, since it
 * is free: a barcode, then any text the shell or browser can recognise, through the visual matcher.
 * The server's AI model reads the photo when that finds nothing.
 */
export function useCoverScan() {
  const job = useScanJob<CoverScanResult>()
  const preview = usePhotoPreview()
  const { photoScansOff } = useScanCapabilities()

  async function readCover(canvas: HTMLCanvasElement, base64: string, signal: AbortSignal): Promise<CoverScanResult> {
    const isbn = await findIsbn(canvas)
    const lines = await recognizeText(canvas, () => Promise.resolve(base64)).catch(() => null)
    if (isbn || lines?.length) {
      const local = await visualMatch({ lines: matchLines(lines ?? []), isbn }, signal)
      if (local.matches.length > 0 || photoScansOff.value) return { matches: local.matches, title: null, author: local.author, isbn }
    }
    if (photoScansOff.value) throw new ScanError('photoScansOff')

    const scanned = await visionScan({ kind: 'cover', image: base64 }, signal)
    const [cover] = scanned.books
    return { matches: cover?.matches ?? [], title: cover?.title ?? null, author: cover?.author ?? null, isbn }
  }

  function scan(file: Blob): Promise<CoverScanResult | null> {
    return job.run(async (signal) => {
      const canvas = await drawPhoto(file, PHOTO_LONG_EDGE.cover)
      const photo = await encodeJpeg(canvas)
      preview.show(photo.blob)
      return readCover(canvas, photo.base64, signal)
    })
  }

  function reset(): void {
    job.reset()
    preview.clear()
  }

  return { phase: job.phase, result: job.result, failure: job.failure, previewUrl: preview.url, scan, reset }
}
