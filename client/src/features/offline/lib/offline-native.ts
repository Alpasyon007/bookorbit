import { isNativeApp } from '@/features/native/platform'
import { nativeOffline, type NativeOfflinePlugin } from '@/features/native/offline-plugin'
import { isBundledApp, nativeServerInstanceId, nativeServerOrigin } from '@/features/native/net/server-origin'

/**
 * True in the app before any server was chosen. Every request then gets the app's offline answer,
 * which says nothing about a server, so sync and download checks keep quiet until one is chosen.
 */
export function noServerChosen(): boolean {
  return isBundledApp() && nativeServerOrigin() === null
}

/** The Android app's download service, or null in a browser or a shell without it. */
export function nativeOfflineStore(): NativeOfflinePlugin | null {
  return isNativeApp() ? (nativeOffline() ?? null) : null
}

/**
 * The server instance offline data belongs to in the app, whose one origin serves every server.
 * Null in a browser, where each server has its own origin and so its own storage.
 */
export function currentInstanceId(): string | null {
  return nativeOfflineStore() ? nativeServerInstanceId() : null
}

/** Whether data saved for a server instance belongs to the current one. Unknown on either side counts as a match. */
export function isCurrentInstance(value: { instanceId?: string | null }): boolean {
  const current = currentInstanceId()
  const own = value.instanceId ?? null
  return current === null || own === null || own === current
}
