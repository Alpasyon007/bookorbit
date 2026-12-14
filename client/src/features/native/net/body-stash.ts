import { encodeMultipart } from './multipart'

/** The Android app's plugin that receives request bodies the WebView would otherwise hide from it. */
export const BOOKORBIT_HTTP_PLUGIN = 'BookOrbitHttp'

/** The header that tells the app's API proxy which stashed body belongs to a request. */
export const STASH_HEADER = 'X-BookOrbitPP-Body'

/** Raw bytes per bridge message. Base64 adds a third, and every message is copied on both sides. */
export const STASH_CHUNK_BYTES = 512 * 1024

export interface UploadProgressEvent {
  id?: string
  stashId?: string
  sent: number
  total: number
}

export interface PluginListenerHandle {
  remove(): Promise<void> | void
}

export interface BookOrbitHttpPlugin {
  stash(options: { data: string; encoding: 'utf8' | 'base64' }): Promise<{ id: string }>
  stashBegin(): Promise<{ id: string }>
  stashAppend(options: { id: string; data: string }): Promise<void>
  stashEnd(options: { id: string }): Promise<{ bytes: number }>
  stashDrop(options: { id: string }): Promise<void>
  addListener?(eventName: 'uploadProgress', listener: (event: UploadProgressEvent) => void): Promise<PluginListenerHandle> | PluginListenerHandle
}

export type StashableBody = BodyInit | Document

/** A body reduced to text or a Blob, with the Content-Type a browser would have sent for it. */
export interface PreparedBody {
  text?: string
  blob?: Blob
  contentType: string | null
}

export interface StashOptions {
  signal?: AbortSignal
  isCancelled?: () => boolean
  onProgress?: (stashed: number, total: number) => void
}

export async function prepareBody(body: StashableBody): Promise<PreparedBody> {
  if (typeof body === 'string') return { text: body, contentType: 'text/plain;charset=UTF-8' }
  if (body instanceof URLSearchParams) return { text: body.toString(), contentType: 'application/x-www-form-urlencoded;charset=UTF-8' }
  if (body instanceof FormData) return encodeMultipart(body)
  if (body instanceof Blob) return { blob: body, contentType: body.type || null }
  if (body instanceof ArrayBuffer) return { blob: new Blob([body]), contentType: null }
  if (ArrayBuffer.isView(body)) {
    return { blob: new Blob([new Uint8Array(body.buffer, body.byteOffset, body.byteLength) as BlobPart]), contentType: null }
  }
  if (typeof ReadableStream !== 'undefined' && body instanceof ReadableStream) return { blob: await readStream(body), contentType: null }
  if (typeof Document !== 'undefined' && body instanceof Document) {
    const html = body.documentElement?.namespaceURI === 'http://www.w3.org/1999/xhtml'
    return {
      text: new XMLSerializer().serializeToString(body),
      contentType: html ? 'text/html;charset=UTF-8' : 'application/xml;charset=UTF-8',
    }
  }
  return { text: String(body), contentType: 'text/plain;charset=UTF-8' }
}

export function preparedSize(prepared: PreparedBody): number {
  if (prepared.blob) return prepared.blob.size
  return new TextEncoder().encode(prepared.text ?? '').byteLength
}

/** Hands a body to the app in pieces the bridge can carry. Resolves with the stash id the request must name. */
export async function stashBody(
  plugin: BookOrbitHttpPlugin,
  prepared: PreparedBody,
  options: StashOptions = {},
): Promise<{ id: string; bytes: number }> {
  throwIfCancelled(options)
  let blob = prepared.blob
  if (!blob) {
    const text = prepared.text ?? ''
    const encoded = new TextEncoder().encode(text)
    if (encoded.byteLength <= STASH_CHUNK_BYTES) {
      const { id } = await plugin.stash({ data: text, encoding: 'utf8' })
      return finishSmall(plugin, id, encoded.byteLength, options)
    }
    blob = new Blob([encoded as BlobPart])
  }

  const total = blob.size
  if (total <= STASH_CHUNK_BYTES) {
    const data = await blobToBase64(blob)
    throwIfCancelled(options)
    const { id } = await plugin.stash({ data, encoding: 'base64' })
    return finishSmall(plugin, id, total, options)
  }

  const { id } = await plugin.stashBegin()
  try {
    for (let offset = 0; offset < total; offset += STASH_CHUNK_BYTES) {
      throwIfCancelled(options)
      const end = Math.min(offset + STASH_CHUNK_BYTES, total)
      await plugin.stashAppend({ id, data: await blobToBase64(blob.slice(offset, end)) })
      options.onProgress?.(end, total)
    }
    throwIfCancelled(options)
    const { bytes } = await plugin.stashEnd({ id })
    throwIfCancelled(options)
    return { id, bytes }
  } catch (error) {
    await plugin.stashDrop({ id }).catch(() => undefined)
    throw error
  }
}

async function finishSmall(plugin: BookOrbitHttpPlugin, id: string, bytes: number, options: StashOptions): Promise<{ id: string; bytes: number }> {
  if (isCancelled(options)) {
    await plugin.stashDrop({ id }).catch(() => undefined)
    throwIfCancelled(options)
  }
  options.onProgress?.(bytes, bytes)
  return { id, bytes }
}

function isCancelled(options: StashOptions): boolean {
  return options.signal?.aborted === true || options.isCancelled?.() === true
}

function throwIfCancelled(options: StashOptions): void {
  if (!isCancelled(options)) return
  if (options.signal?.aborted) throw options.signal.reason ?? abortError()
  throw abortError()
}

function abortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError')
}

async function readStream(stream: ReadableStream): Promise<Blob> {
  const reader = stream.getReader()
  const chunks: BlobPart[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value !== undefined) chunks.push(value as BlobPart)
  }
  return new Blob(chunks)
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result)
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(blob)
  })
}
