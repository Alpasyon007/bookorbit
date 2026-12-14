import { VISUAL_MATCH_MAX_LINE_LENGTH, VISUAL_MATCH_MAX_LINES } from '@bookorbit/types'
import { nativePlugin } from '@/features/native/platform'

/**
 * The Android shell's on-device text recognition, when it registers one. `image` is a JPEG as
 * base64 without a `data:` prefix; `lines` comes back in reading order.
 */
export const TEXT_RECOGNITION_PLUGIN = 'BookOrbitTextRecognition'

export interface TextRecognitionPlugin {
  recognize(options: { image: string }): Promise<{ lines?: unknown }>
}

interface DetectedText {
  rawValue: string
  boundingBox: DOMRectReadOnly
}

type TextDetectorConstructor = new () => { detect(source: CanvasImageSource): Promise<DetectedText[]> }

function shellRecognizer(): TextRecognitionPlugin | undefined {
  return nativePlugin<TextRecognitionPlugin>(TEXT_RECOGNITION_PLUGIN)
}

function browserDetector(): TextDetectorConstructor | undefined {
  return (globalThis as { TextDetector?: TextDetectorConstructor }).TextDetector
}

/** Whether this device can read text in a photo by itself, without the server's AI model. */
export function canRecognizeText(): boolean {
  return shellRecognizer() !== undefined || browserDetector() !== undefined
}

export function cleanLines(lines: unknown): string[] {
  if (!Array.isArray(lines)) return []
  return lines.map((line) => (typeof line === 'string' ? line.replace(/\s+/g, ' ').trim() : '')).filter((line) => line.length > 0)
}

/** Lines as the visual matcher takes them: at most its line count, each cut to its length. */
export function matchLines(lines: readonly string[]): string[] {
  return lines.slice(0, VISUAL_MATCH_MAX_LINES).map((line) => line.slice(0, VISUAL_MATCH_MAX_LINE_LENGTH))
}

/**
 * The text in the picture, top to bottom, or null when this device has no way to read it. The JPEG
 * is only encoded when the shell asks for one.
 */
export async function recognizeText(canvas: HTMLCanvasElement, jpegBase64: () => Promise<string>): Promise<string[] | null> {
  const shell = shellRecognizer()
  if (shell) {
    const { lines } = await shell.recognize({ image: await jpegBase64() })
    return cleanLines(lines)
  }
  const Detector = browserDetector()
  if (!Detector) return null
  const blocks = await new Detector().detect(canvas)
  const ordered = [...blocks].sort((a, b) => a.boundingBox.top - b.boundingBox.top || a.boundingBox.left - b.boundingBox.left)
  return cleanLines(ordered.map((block) => block.rawValue))
}
