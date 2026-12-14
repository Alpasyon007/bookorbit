import { nativePlugin } from '@/features/native/platform'

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled'

export interface ShareImageOptions {
  filename: string
  title: string
  text?: string
}

/**
 * Optional plugin of the Android shell. Its WebView has no Web Share API and cannot save a blob URL,
 * so an image only leaves the app through the shell when the shell offers this.
 */
interface NativeImageSharePlugin {
  shareImage(options: { base64: string; mimeType: string; filename: string; title: string; text?: string }): Promise<{ shared?: boolean } | void>
}

export const NATIVE_IMAGE_SHARE_PLUGIN = 'BookOrbitShare'

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let offset = 0; offset < buffer.length; offset += chunk) {
    binary += String.fromCharCode(...buffer.subarray(offset, offset + chunk))
  }
  return btoa(binary)
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** Hands an image to the system share sheet where one takes files, and saves it as a download otherwise. */
export async function shareImage(blob: Blob, options: ShareImageOptions): Promise<ShareOutcome> {
  const native = nativePlugin<NativeImageSharePlugin>(NATIVE_IMAGE_SHARE_PLUGIN)
  if (native?.shareImage) {
    const result = await native.shareImage({
      base64: await blobToBase64(blob),
      mimeType: blob.type || 'image/png',
      filename: options.filename,
      title: options.title,
      text: options.text,
    })
    return result && result.shared === false ? 'cancelled' : 'shared'
  }

  const file = new File([blob], options.filename, { type: blob.type || 'image/png' })
  const data: ShareData = { files: [file], title: options.title, text: options.text }
  if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share(data)
      return 'shared'
    } catch (error) {
      if (isAbort(error)) return 'cancelled'
    }
  }

  download(blob, options.filename)
  return 'downloaded'
}
