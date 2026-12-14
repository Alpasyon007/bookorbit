import { ref } from 'vue'
import { nativePlugin } from './platform'
import { isBundledApp, nativeServerInstanceId, nativeServerOrigin } from './net/server-origin'

export interface ServerConfigState {
  url: string | null
  instanceId: string | null
  reachable: boolean
  recent: string[]
}

export interface ServerConfigPlugin {
  get(): Promise<ServerConfigState>
  select(options: { url: string }): Promise<{ url: string; instanceId: string | null }>
  forget(options: { url: string }): Promise<void>
}

export type ServerChoiceError = 'invalid' | 'unavailable' | 'failed'

/** True in the Android app before any server was chosen: there is no session to ask about yet. */
export function needsServerChoice(): boolean {
  return isBundledApp() && nativeServerOrigin() === null
}

/** The origin a typed address points at, or null. A bare host gets `https://`; a pasted page path is dropped. */
export function normalizeServerAddress(raw: string): string | null {
  let value = raw.trim()
  if (!value) return null
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`
  try {
    const url = new URL(value)
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname) return null
    return url.origin
  } catch {
    return null
  }
}

export function isUnencryptedAddress(url: string | null): boolean {
  return url?.startsWith('http://') === true
}

/** Capacitor rejects with an error object, though a bridge may hand over a plain `{ message }`. */
function messageOf(reason: unknown): string | null {
  const message = (reason as { message?: unknown } | null)?.message
  return typeof message === 'string' && message ? message : null
}

/** Reloads so the app's document-start global names the new server. Another server starts over at the root. */
function reloadFor(instanceId: string | null): void {
  const previous = nativeServerInstanceId()
  if (previous !== null && previous === instanceId) window.location.reload()
  else window.location.replace('/')
}

/** The server the Android app talks to, the recent ones, and choosing another. */
export function useNativeServer() {
  const available = isBundledApp()
  const server = ref<string | null>(available ? nativeServerOrigin() : null)
  const recent = ref<string[]>([])
  const connecting = ref(false)
  const error = ref<ServerChoiceError | null>(null)
  const errorDetail = ref<string | null>(null)

  function plugin(): ServerConfigPlugin | undefined {
    return available ? nativePlugin<ServerConfigPlugin>('ServerConfig') : undefined
  }

  function fail(reason: ServerChoiceError, detail: string | null = null): false {
    error.value = reason
    errorDetail.value = detail
    return false
  }

  async function load(): Promise<void> {
    const native = plugin()
    if (!native) return
    try {
      const state = await native.get()
      recent.value = state.recent.filter((url) => url !== server.value)
    } catch {
      recent.value = []
    }
  }

  /** Chooses the server, then reloads the page. Resolves false, with `error` set, when it could not. */
  async function connect(raw: string): Promise<boolean> {
    if (connecting.value) return false
    error.value = null
    errorDetail.value = null
    const url = normalizeServerAddress(raw)
    if (!url) return fail('invalid')
    const native = plugin()
    if (!native) return fail('unavailable')
    connecting.value = true
    try {
      const result = await native.select({ url })
      reloadFor(result.instanceId)
      return true
    } catch (reason) {
      connecting.value = false
      return fail('failed', messageOf(reason))
    }
  }

  async function forget(url: string): Promise<void> {
    const native = plugin()
    if (!native) return
    try {
      await native.forget({ url })
      recent.value = recent.value.filter((entry) => entry !== url)
    } catch {
      await load()
    }
  }

  return { available, server, recent, connecting, error, errorDetail, load, connect, forget }
}
