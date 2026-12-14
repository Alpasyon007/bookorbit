import { toast } from 'vue-sonner'
import { i18n } from '@/i18n'
import { isNativeApp, nativePlugin } from './platform'
import { isBundledApp, nativeServerOrigin, serverUrl } from './net/server-origin'

/**
 * The Android app's "Save file to device" plugin: it writes into the phone's Downloads folder. Books
 * kept inside the app for offline reading are a different store. The WebView ignores `<a download>`:
 * a blob: or data: link does nothing at all, and an http(s) link loses the name the page gave it.
 */
export const NATIVE_DOWNLOADS_PLUGIN = 'BookOrbitDownloads'

/** Raw bytes per bridge message. Base64 adds a third, and every message is copied on both sides. */
export const NATIVE_DOWNLOAD_CHUNK_BYTES = 512 * 1024

export interface NativeDownloadsPlugin {
  begin(options: { filename?: string; mimeType?: string }): Promise<{ id: string }>
  append(options: { id: string; data: string }): Promise<void>
  finish(options: { id: string }): Promise<{ filename?: string } | void>
  cancel(options: { id: string }): Promise<void>
  enqueue(options: { url: string; filename?: string; mimeType?: string }): Promise<void>
}

export interface DownloadRequest {
  url: string
  filename?: string
}

interface DownloadsHook {
  saveUrl(url: string): void
}

declare global {
  interface Window {
    /** Called by the shell when the WebView itself was asked to download a blob: URL. */
    __bookorbitppDownloads?: DownloadsHook
  }
}

function downloadsPlugin(): NativeDownloadsPlugin | undefined {
  return isNativeApp() ? nativePlugin<NativeDownloadsPlugin>(NATIVE_DOWNLOADS_PLUGIN) : undefined
}

export function canDownloadNatively(): boolean {
  return downloadsPlugin() !== undefined
}

function chunkToBase64(chunk: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result)
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(chunk)
  })
}

/** Writes a blob into the device's Downloads folder, a chunk at a time. Resolves with the saved name. */
export async function saveBlobNatively(blob: Blob, filename?: string): Promise<string | undefined> {
  const native = downloadsPlugin()
  if (!native) throw new Error('Native downloads are not available')
  const { id } = await native.begin({ filename, mimeType: blob.type || undefined })
  try {
    for (let offset = 0; offset < blob.size; offset += NATIVE_DOWNLOAD_CHUNK_BYTES) {
      await native.append({ id, data: await chunkToBase64(blob.slice(offset, offset + NATIVE_DOWNLOAD_CHUNK_BYTES)) })
    }
    const result = await native.finish({ id })
    return result?.filename ?? filename
  } catch (error) {
    await native.cancel({ id }).catch(() => undefined)
    throw error
  }
}

/**
 * The download a click on this link would start, when the WebView cannot carry it out itself. An
 * unnamed http(s) link is left alone: the WebView hands it to the shell with the server's
 * Content-Disposition, which names it better than the URL could.
 */
export function downloadRequestFor(anchor: HTMLAnchorElement): DownloadRequest | null {
  const href = anchor.href
  if (!href) return null
  const scheme = href.slice(0, Math.max(0, href.indexOf(':'))).toLowerCase()
  const filename = anchor.getAttribute('download')?.trim() || undefined
  if (scheme === 'blob' || scheme === 'data') return { url: href, filename }
  if ((scheme === 'http' || scheme === 'https') && filename) return { url: href, filename }
  return null
}

function reportFailure(): void {
  toast.error(i18n.global.t('bookorbitpp.native.downloads.failed'))
}

/**
 * The address the system downloader fetches a link from, or null when only the page can read it
 * (blob:, data:, files bundled with the app). The app's page is local and answers `/api` itself, so
 * those requests go to the chosen server's own address instead.
 */
export function systemDownloadUrl(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url, window.location.href)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (!isBundledApp() || parsed.origin !== window.location.origin) return parsed.href
  if (!nativeServerOrigin() || !parsed.pathname.startsWith('/api/')) return null
  return serverUrl(`${parsed.pathname}${parsed.search}`)
}

async function complete(request: DownloadRequest, body: Promise<Response> | null): Promise<void> {
  const native = downloadsPlugin()
  if (!native) return
  try {
    if (!body) {
      await native.enqueue({ url: request.url, filename: request.filename })
      return
    }
    const response = await body
    if (!response.ok) throw new Error(`Download read failed with status ${response.status}`)
    await saveBlobNatively(await response.blob(), request.filename)
  } catch {
    reportFailure()
  }
}

/** Saves a file to the device through the app. The read of a blob: URL begins before this returns. */
export function startNativeDownload(request: DownloadRequest): Promise<void> {
  const remote = systemDownloadUrl(request.url)
  // Callers revoke their object URL right after `click()`, so the read cannot wait for a later tick.
  const body = remote ? null : fetch(request.url)
  return complete({ ...request, url: remote ?? request.url }, body)
}

let uninstall: (() => void) | null = null

/**
 * Routes the web client's downloads through the Android shell. Most of them are a throwaway
 * `<a download>` that is clicked without ever entering the document, so a document listener
 * cannot see them; wrapping `HTMLAnchorElement.prototype.click` can. Real taps on links in the
 * page are caught by the listener. Does nothing in a browser. Returns the undo.
 */
export function installNativeDownloads(): () => void {
  if (uninstall) return uninstall
  if (!canDownloadNatively()) return () => undefined

  const originalClick = Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, 'click')
  const nativeClick = HTMLElement.prototype.click
  HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) {
    const request = downloadRequestFor(this)
    if (request) {
      void startNativeDownload(request)
      return
    }
    nativeClick.call(this)
  }

  function handleDocumentClick(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0) return
    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
    if (!(anchor instanceof HTMLAnchorElement)) return
    const request = downloadRequestFor(anchor)
    if (!request) return
    event.preventDefault()
    void startNativeDownload(request)
  }

  document.addEventListener('click', handleDocumentClick)
  window.__bookorbitppDownloads = { saveUrl: (url) => void startNativeDownload({ url }) }

  uninstall = () => {
    if (originalClick) Object.defineProperty(HTMLAnchorElement.prototype, 'click', originalClick)
    else delete (HTMLAnchorElement.prototype as Partial<HTMLAnchorElement>).click
    document.removeEventListener('click', handleDocumentClick)
    delete window.__bookorbitppDownloads
    uninstall = null
  }
  return uninstall
}
