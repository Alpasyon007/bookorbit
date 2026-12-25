import type { Router } from 'vue-router'
import { HOME_ROOT_NAME } from '@/features/app-shell/lib/app-tabs'
import { isNativeApp, nativePlugin } from '../platform'
import { runBackHandlers } from './backHandlers'
import { dismissModal, dismissRekaLayer } from './dismissOverlay'

/** The Android app's own: hands the system Back button to the page instead of closing the app. */
export const BACK_PLUGIN = 'BookOrbitBack'

export interface BackPlugin {
  addListener(event: 'back', listener: () => void): unknown
  leaveApp(): Promise<void>
}

/** Where Back leaves the app. Whatever is behind these in history would only lead back to them. */
const LEAVE_ROUTE_NAMES: ReadonlySet<unknown> = new Set([HOME_ROOT_NAME, 'login', 'setup'])

function previousPage(router: Router): boolean {
  const back = router.options.history.state.back
  if (typeof back !== 'string') return false
  // Signing in leaves the login page behind the first page; Back must not return to it.
  return router.currentRoute.value.meta.public === true || router.resolve(back).meta.public !== true
}

export function goBack(router: Router, leaveApp: () => void): void {
  if (dismissRekaLayer() || runBackHandlers('dialog') || dismissModal() || runBackHandlers('panel')) return
  if (LEAVE_ROUTE_NAMES.has(router.currentRoute.value.name)) leaveApp()
  else if (previousPage(router)) router.back()
  // Opened straight onto this page, from the home-screen widget say: Home comes before leaving.
  else void router.replace({ name: HOME_ROOT_NAME })
}

/** main.ts calls it once the router is installed. Inert in a browser, which has its own back button. */
export function startBackNavigation(router: Router): void {
  const plugin = isNativeApp() ? nativePlugin<BackPlugin>(BACK_PLUGIN) : undefined
  if (!plugin) return
  const leaveApp = () => void plugin.leaveApp().catch(() => undefined)
  plugin.addListener('back', () => goBack(router, leaveApp))
}
