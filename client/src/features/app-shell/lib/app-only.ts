import type { RouteLocationRaw } from 'vue-router'
import { isAppShellActive } from '../composables/useAppShell'

/** A `beforeEnter` guard for pages only the Android app has: an old link in a browser opens Home instead. */
export function appOnly(): true | RouteLocationRaw {
  return isAppShellActive() || { name: 'dashboard' }
}
