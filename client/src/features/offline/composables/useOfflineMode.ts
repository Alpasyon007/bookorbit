import { computed, effectScope, readonly, type ComputedRef, type Ref } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { useOnline } from '@vueuse/core'
import { useSessionBootstrap } from '@/features/auth/composables/useSessionBootstrap'
import { isBundledApp } from '@/features/native/net/server-origin'
import { noServerChosen } from '../lib/offline-native'
import { onServerBack, probeServer, useServerReachable } from '../lib/offline-reachability'

interface OfflineModeState {
  offline: ComputedRef<boolean>
  serverReachable: Readonly<Ref<boolean | null>>
}

let state: OfflineModeState | null = null

function createState(): OfflineModeState {
  // Detached: the first caller may be a page, and this must outlive it.
  return effectScope(true).run(() => {
    const online = useOnline()
    const serverReachable = useServerReachable()
    const { unreachable } = useSessionBootstrap()
    // A browser has nothing to work with offline, so it is never in this mode. With no server chosen yet
    // the app is not offline either, it is choosing one on the login page.
    const offline = computed(() => isBundledApp() && !noServerChosen() && (!online.value || serverReachable.value === false || unreachable.value))
    return { offline, serverReachable }
  })!
}

/**
 * Starts following whether the server can be reached: the app's own reports where there are
 * any, the browser's connection and the session check otherwise. When the app finds the server
 * again the session check runs at once instead of waiting for its next retry.
 */
export function startOfflineMode(): OfflineModeState {
  if (state) return state
  state = createState()
  onServerBack(() => {
    void useSessionBootstrap().retryNow()
  })
  return state
}

/** True when a route is marked `offlineCapable`, so it can be shown with no server. */
export function routeWorksOffline(route: Pick<RouteLocationNormalizedLoaded, 'meta'>): boolean {
  return route.meta.offlineCapable === true
}

/**
 * Whether the app is working without its server. In the Android app this replaces the full-screen
 * reconnect page: the app stays usable, pages that need the server say so, and downloads open.
 */
export function useOfflineMode() {
  const { offline, serverReachable } = startOfflineMode()

  async function retry(): Promise<void> {
    await probeServer()
    await useSessionBootstrap().retryNow()
  }

  return { offline, serverReachable: readonly(serverReachable), retry, routeWorksOffline }
}

/** For tests only. */
export function resetOfflineModeForTests(): void {
  state = null
}
