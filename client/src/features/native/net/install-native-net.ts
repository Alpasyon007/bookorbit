import { isNativeApp, nativePlugin } from '../platform'
import {
  BOOKORBIT_HTTP_PLUGIN,
  STASH_HEADER,
  prepareBody,
  preparedSize,
  stashBody,
  type BookOrbitHttpPlugin,
  type PluginListenerHandle,
  type StashableBody,
  type UploadProgressEvent,
} from './body-stash'

/**
 * In the Android app the WebView hands `/api` requests to native code, but without their bodies.
 * So a request with a body first gives the body to the app ("stash"), then goes out with
 * `X-BookOrbitPP-Body: <id>` and no body; the app's proxy puts the body back. Pages keep using
 * plain fetch, XMLHttpRequest and sendBeacon.
 */

/** Share of an XHR's upload progress given to handing the body over; the rest is the real upload. */
const STASH_PROGRESS_SHARE = 0.2
const UNSENT = 0
const HEADERS_RECEIVED = 2
const DONE = 4

type XhrBody = Document | XMLHttpRequestBodyInit | null | undefined
type UploadEndType = 'load' | 'abort' | 'error' | 'timeout'

interface PendingSend {
  cancelled: boolean
  sent: boolean
  id: string | null
}

interface XhrState {
  method: string
  url: string
  async: boolean
  headers: Set<string>
  pending: PendingSend | null
}

const xhrStates = new WeakMap<XMLHttpRequest, XhrState>()
const progressRoutes = new Map<string, (sent: number, total: number) => void>()
let uninstall: (() => void) | null = null

function noop(): void {}

function isApiUrl(url: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url, window.location.href)
  } catch {
    return false
  }
  return parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')
}

function carriesBody(method: string): boolean {
  const upper = method.toUpperCase()
  return upper !== 'GET' && upper !== 'HEAD'
}

function dispatchProgress(target: EventTarget, type: string, loaded: number, total: number): void {
  target.dispatchEvent(new ProgressEvent(type, { lengthComputable: total > 0, loaded, total }))
}

function requestOptions(request: Request | null): RequestInit {
  if (!request) return {}
  return {
    credentials: request.credentials,
    cache: request.cache,
    redirect: request.redirect,
    referrerPolicy: request.referrerPolicy,
    integrity: request.integrity,
    keepalive: request.keepalive,
  }
}

function patchFetch(plugin: BookOrbitHttpPlugin): () => void {
  const original = window.fetch
  if (typeof original !== 'function') return noop

  const patched = async function fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const request = input instanceof Request ? input : null
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
    const url = request ? request.url : input instanceof URL ? input.href : String(input)
    const body = init?.body ?? request?.body ?? null
    if (body == null || !carriesBody(method) || !isApiUrl(url)) return original.call(window, input, init)

    const signal = init?.signal ?? request?.signal ?? undefined
    const headers = new Headers(init?.headers ?? request?.headers)
    const prepared = await prepareBody(body)
    if (prepared.contentType && !headers.has('Content-Type')) headers.set('Content-Type', prepared.contentType)
    const { id } = await stashBody(plugin, prepared, { signal })
    headers.set(STASH_HEADER, id)
    try {
      return await original.call(window, url, { ...requestOptions(request), ...init, method, headers, body: undefined, signal })
    } catch (error) {
      void plugin.stashDrop({ id }).catch(noop)
      throw error
    }
  }

  window.fetch = patched
  return () => {
    if (window.fetch === patched) window.fetch = original
  }
}

/** Per spec an aborted or failed send reports DONE during its events; the deferred real request is still OPENED. */
function setReadyState(xhr: XMLHttpRequest, value: number): void {
  Object.defineProperty(xhr, 'readyState', { configurable: true, get: () => value })
}

function clearReadyState(xhr: XMLHttpRequest): void {
  if (Object.prototype.hasOwnProperty.call(xhr, 'readyState')) delete (xhr as { readyState?: number }).readyState
}

function failBeforeSend(xhr: XMLHttpRequest, type: 'abort' | 'error'): void {
  setReadyState(xhr, DONE)
  xhr.dispatchEvent(new Event('readystatechange'))
  dispatchProgress(xhr.upload, type, 0, 0)
  dispatchProgress(xhr.upload, 'loadend', 0, 0)
  dispatchProgress(xhr, type, 0, 0)
  dispatchProgress(xhr, 'loadend', 0, 0)
  if (type === 'abort') setReadyState(xhr, UNSENT)
}

/** The real request has no body, so its upload events are made here: native progress, then the end. */
function followUpload(xhr: XMLHttpRequest, id: string, total: number): void {
  const upload = xhr.upload
  const handedOver = Math.round(total * STASH_PROGRESS_SHARE)
  let done = false

  function finish(type: UploadEndType) {
    if (done) return
    done = true
    progressRoutes.delete(id)
    xhr.removeEventListener('readystatechange', handleReadyState)
    xhr.removeEventListener('abort', handleAbort)
    xhr.removeEventListener('error', handleError)
    xhr.removeEventListener('timeout', handleTimeout)
    const loaded = type === 'load' ? total : 0
    const reported = type === 'load' ? total : 0
    if (type === 'load') dispatchProgress(upload, 'progress', total, total)
    dispatchProgress(upload, type, loaded, reported)
    dispatchProgress(upload, 'loadend', loaded, reported)
  }

  function handleReadyState() {
    if (xhr.readyState === HEADERS_RECEIVED || (xhr.readyState === DONE && xhr.status !== 0)) finish('load')
  }

  function handleAbort() {
    finish('abort')
  }

  function handleError() {
    finish('error')
  }

  function handleTimeout() {
    finish('timeout')
  }

  progressRoutes.set(id, (sent, nativeTotal) => {
    if (done || nativeTotal <= 0) return
    const fraction = Math.min(1, sent / nativeTotal)
    dispatchProgress(upload, 'progress', handedOver + Math.round((total - handedOver) * fraction), total)
  })
  xhr.addEventListener('readystatechange', handleReadyState)
  xhr.addEventListener('abort', handleAbort)
  xhr.addEventListener('error', handleError)
  xhr.addEventListener('timeout', handleTimeout)
}

function patchXhr(plugin: BookOrbitHttpPlugin): () => void {
  const Xhr = window.XMLHttpRequest
  if (typeof Xhr !== 'function') return noop
  const proto = Xhr.prototype
  const original = { open: proto.open, setRequestHeader: proto.setRequestHeader, send: proto.send, abort: proto.abort }

  function sendStashed(xhr: XMLHttpRequest, state: XhrState, body: StashableBody) {
    const pending: PendingSend = { cancelled: false, sent: false, id: null }
    state.pending = pending
    void (async () => {
      try {
        const prepared = await prepareBody(body)
        if (pending.cancelled) return
        const total = preparedSize(prepared)
        dispatchProgress(xhr.upload, 'loadstart', 0, total)
        const { id } = await stashBody(plugin, prepared, {
          isCancelled: () => pending.cancelled,
          onProgress: (stashed) => dispatchProgress(xhr.upload, 'progress', Math.round(stashed * STASH_PROGRESS_SHARE), total),
        })
        pending.id = id
        if (pending.cancelled) {
          void plugin.stashDrop({ id }).catch(noop)
          return
        }
        if (prepared.contentType && !state.headers.has('content-type')) original.setRequestHeader.call(xhr, 'Content-Type', prepared.contentType)
        original.setRequestHeader.call(xhr, STASH_HEADER, id)
        followUpload(xhr, id, total)
        pending.sent = true
        state.pending = null
        original.send.call(xhr)
      } catch {
        if (pending.cancelled) return
        if (pending.id) void plugin.stashDrop({ id: pending.id }).catch(noop)
        state.pending = null
        failBeforeSend(xhr, 'error')
      }
    })()
  }

  proto.open = function open(this: XMLHttpRequest, ...args: unknown[]) {
    const previous = xhrStates.get(this)?.pending
    if (previous) previous.cancelled = true
    clearReadyState(this)
    const [method, url, async] = args
    xhrStates.set(this, {
      method: String(method).toUpperCase(),
      url: url instanceof URL ? url.href : String(url),
      async: args.length < 3 || Boolean(async),
      headers: new Set(),
      pending: null,
    })
    return (original.open as (...openArgs: unknown[]) => void).apply(this, args)
  } as typeof proto.open

  proto.setRequestHeader = function setRequestHeader(this: XMLHttpRequest, name: string, value: string) {
    xhrStates.get(this)?.headers.add(String(name).toLowerCase())
    return original.setRequestHeader.call(this, name, value)
  }

  proto.send = function send(this: XMLHttpRequest, body?: XhrBody) {
    const state = xhrStates.get(this)
    if (state?.pending) throw new DOMException('The object is in an invalid state.', 'InvalidStateError')
    if (!state || !state.async || body == null || !carriesBody(state.method) || !isApiUrl(state.url)) return original.send.call(this, body)
    sendStashed(this, state, body)
  }

  proto.abort = function abort(this: XMLHttpRequest) {
    const state = xhrStates.get(this)
    const pending = state?.pending
    if (!state || !pending) return original.abort.call(this)
    pending.cancelled = true
    state.pending = null
    if (pending.id) void plugin.stashDrop({ id: pending.id }).catch(noop)
    failBeforeSend(this, 'abort')
  }

  return () => {
    proto.open = original.open
    proto.setRequestHeader = original.setRequestHeader
    proto.send = original.send
    proto.abort = original.abort
  }
}

/** sendBeacon must answer at once, so the stash and the request finish after it returned. */
function patchBeacon(): () => void {
  const original: Navigator['sendBeacon'] | undefined = typeof navigator.sendBeacon === 'function' ? navigator.sendBeacon : undefined
  if (!original) return noop
  const send = original
  const hadOwn = Object.prototype.hasOwnProperty.call(navigator, 'sendBeacon')

  function sendBeacon(url: string | URL, data?: BodyInit | null): boolean {
    const target = url instanceof URL ? url.href : String(url)
    if (data == null || !isApiUrl(target)) return send.call(navigator, url, data)
    void window.fetch(target, { method: 'POST', body: data, keepalive: true, credentials: 'include' }).catch(noop)
    return true
  }

  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, writable: true, value: sendBeacon })
  return () => {
    if (hadOwn) Object.defineProperty(navigator, 'sendBeacon', { configurable: true, writable: true, value: send })
    else delete (navigator as { sendBeacon?: unknown }).sendBeacon
  }
}

function listenForProgress(plugin: BookOrbitHttpPlugin): () => void {
  if (typeof plugin.addListener !== 'function') return noop
  let handle: PluginListenerHandle | undefined
  let removed = false

  function handleProgress(event: UploadProgressEvent) {
    const id = event.id ?? event.stashId
    if (id) progressRoutes.get(id)?.(event.sent, event.total)
  }

  void Promise.resolve(plugin.addListener('uploadProgress', handleProgress))
    .then((listener) => {
      if (removed) void listener.remove()
      else handle = listener
    })
    .catch(noop)

  return () => {
    removed = true
    progressRoutes.clear()
    if (handle) void handle.remove()
  }
}

/**
 * Patches fetch, XMLHttpRequest and sendBeacon when running in the Android app with the
 * `BookOrbitHttp` plugin; does nothing elsewhere. Returns the undo.
 */
export function installNativeNet(): () => void {
  if (uninstall) return uninstall
  if (!isNativeApp()) return noop
  const plugin = nativePlugin<BookOrbitHttpPlugin>(BOOKORBIT_HTTP_PLUGIN)
  if (!plugin) return noop

  const undo = [patchFetch(plugin), patchXhr(plugin), patchBeacon(), listenForProgress(plugin)]
  uninstall = () => {
    for (const step of undo) step()
    uninstall = null
  }
  return uninstall
}

installNativeNet()
