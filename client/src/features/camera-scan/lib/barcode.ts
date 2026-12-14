import { canonicalizeBookRequestIsbn } from '@bookorbit/types'
import { decodeEan13, toLuminance } from './ean13'

interface DetectedBarcode {
  rawValue: string
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike
  getSupportedFormats?: () => Promise<string[]>
}

let detector: Promise<BarcodeDetectorLike | null> | null = null

/** The platform's own detector, where the browser has one that reads book barcodes. */
function platformDetector(): Promise<BarcodeDetectorLike | null> {
  detector ??= (async () => {
    const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector
    if (!Detector) return null
    try {
      const formats = await Detector.getSupportedFormats?.()
      if (formats && !formats.includes('ean_13')) return null
      return new Detector({ formats: ['ean_13'] })
    } catch {
      return null
    }
  })()
  return detector
}

/** An ISBN-13 from a scanned or typed code, ISBN-10 converted; null for anything that is not a book's. */
export function toIsbn(raw: string): string | null {
  return canonicalizeBookRequestIsbn(raw, raw)
}

/**
 * The ISBN printed as a barcode in the picture. The platform detector goes first where there is one;
 * the built-in EAN-13 reader covers browsers and WebViews without it, and anything it missed.
 */
export async function findIsbn(canvas: HTMLCanvasElement): Promise<string | null> {
  const platform = await platformDetector()
  if (platform) {
    try {
      for (const barcode of await platform.detect(canvas)) {
        const isbn = toIsbn(barcode.rawValue)
        if (isbn) return isbn
      }
    } catch {
      // A detector that fails on one frame leaves the built-in reader to try it.
    }
  }
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context || canvas.width === 0 || canvas.height === 0) return null
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
  const code = decodeEan13(toLuminance(pixels.data, pixels.width, pixels.height))
  return code ? toIsbn(code) : null
}
