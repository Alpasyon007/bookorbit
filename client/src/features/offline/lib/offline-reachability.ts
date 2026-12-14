import { readonly, shallowRef } from 'vue'
import { isNativeApp, nativePlugin } from '@/features/native/platform'

interface ListenerHandle {
  remove: () => Promise<void> | void
}

/** The part of the app's `ServerConfig` plugin that reports whether the server answers. */
interface ServerReachabilityPlugin {
  get(): Promise<{ reachable: boolean }>
  probe?(): Promise<{ reachable: boolean }>
  addListener(event: 'reachability', listener: (event: { reachable: boolean }) => void): Promise<ListenerHandle> | ListenerHandle
}

/** What the app last said about the server; null in a browser or before the app has answered. */
const serverReachable = shallowRef<boolean | null>(null)
const backListeners = new Set<() => void>()
let started = false

function plugin(): ServerReachabilityPlugin | undefined {
  return isNativeApp() ? nativePlugin<ServerReachabilityPlugin>('ServerConfig') : undefined
}

function report(reachable: boolean): void {
  const before = serverReachable.value
  serverReachable.value = reachable
  if (reachable && before === false) for (const listener of backListeners) listener()
}

/** Follows the app's reachability reports. Safe to call often; it starts once. */
export function startReachability(): void {
  if (started) return
  const native = plugin()
  if (!native) return
  started = true
  void native
    .get()
    .then((state) => report(state.reachable))
    .catch(() => {})
  void Promise.resolve(native.addListener('reachability', (event) => report(event.reachable === true))).catch(() => {})
}

export function useServerReachable() {
  startReachability()
  return readonly(serverReachable)
}

/** Told when the app finds the server again after losing it. */
export function onServerBack(listener: () => void): () => void {
  startReachability()
  backListeners.add(listener)
  return () => backListeners.delete(listener)
}

/** Asks the app to check the server now. Null where there is no app to ask. */
export async function probeServer(): Promise<boolean | null> {
  const native = plugin()
  if (!native?.probe) return null
  try {
    const { reachable } = await native.probe()
    report(reachable)
    return reachable
  } catch {
    return null
  }
}

/** For tests only. */
export function resetReachabilityForTests(): void {
  serverReachable.value = null
  backListeners.clear()
  started = false
}
