import { VISION_SCAN_MAX_IMAGE_BASE64_LENGTH } from '@bookorbit/types'

/**
 * The long edge each photo is scaled to before it leaves the device. The server reads covers at
 * 1536 and shelves at 2048 pixels, so anything larger only costs upload time on a phone connection.
 */
export const PHOTO_LONG_EDGE = { cover: 1536, shelf: 2048, page: 2048, barcode: 1600 } as const

const JPEG_QUALITIES = [0.85, 0.7, 0.55]

/** The photo could not be decoded here: a HEIC on a browser without HEIC support, or a file that is not an image. */
export class PhotoUnreadableError extends Error {
  constructor() {
    super('The photo could not be read')
    this.name = 'PhotoUnreadableError'
  }
}

export interface EncodedPhoto {
  blob: Blob
  /** The JPEG as base64, without a `data:` prefix, as the scan routes take it. */
  base64: string
}

export function fitWithin(width: number, height: number, longEdge: number): { width: number; height: number } {
  const scale = Math.min(1, longEdge / Math.max(width, height, 1))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export function base64Length(bytes: number): number {
  return Math.ceil(bytes / 3) * 4
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      // Some WebViews refuse the options bag; an <img> applies EXIF orientation on its own.
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** The photo upright and scaled down to `longEdge`, on a canvas the detectors and the encoder share. */
export async function drawPhoto(file: Blob, longEdge: number): Promise<HTMLCanvasElement> {
  let source: ImageBitmap | HTMLImageElement
  try {
    source = await decode(file)
  } catch {
    throw new PhotoUnreadableError()
  }
  try {
    const sourceWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.width
    const sourceHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.height
    if (!sourceWidth || !sourceHeight) throw new PhotoUnreadableError()
    const size = fitWithin(sourceWidth, sourceHeight, longEdge)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext('2d')
    if (!context) throw new PhotoUnreadableError()
    context.drawImage(source, 0, 0, size.width, size.height)
    return canvas
  } finally {
    if (!(source instanceof HTMLImageElement)) source.close()
  }
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new PhotoUnreadableError())), 'image/jpeg', quality)
  })
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''))
    reader.onerror = () => reject(reader.error ?? new PhotoUnreadableError())
    reader.readAsDataURL(blob)
  })
}

/** A JPEG small enough for the scan route's body limit, stepping the quality down until it fits. */
export async function encodeJpeg(canvas: HTMLCanvasElement, maxBase64Length = VISION_SCAN_MAX_IMAGE_BASE64_LENGTH): Promise<EncodedPhoto> {
  for (const quality of JPEG_QUALITIES) {
    const blob = await toBlob(canvas, quality)
    if (base64Length(blob.size) <= maxBase64Length) return { blob, base64: await blobToBase64(blob) }
  }
  throw new PhotoUnreadableError()
}
