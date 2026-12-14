/// <reference types="vite/client" />

import 'vue-router'
import type { Permission } from '@bookorbit/types'
import type { RouteLocationNormalizedLoaded } from 'vue-router'

declare global {
  /** Build date of this modified version, shown in Legal Notices as required by ADDITIONAL_TERMS.md section 3. */
  const __FORK_BUILD_DATE__: string
}

declare module 'vue-router' {
  interface RouteMeta {
    public?: boolean
    /** A list is any of them: one is enough. */
    requiredPermission?: Permission | readonly Permission[]
    forbiddenPermission?: Permission
    permissionFallback?: string
    maxWidth?: string
    title?: string | ((to: RouteLocationNormalizedLoaded) => string)
    /** The view opens with a PageTitleRow, which carries the phone menu and search buttons itself. */
    titleRow?: boolean
    /** BookOrbit++: the route works from downloaded copies while the server is unreachable. */
    offlineCapable?: boolean
    /** BookOrbit++: in the app, the page shown instead while offline (built from downloads). */
    offlineFallback?: 'home' | 'library'
  }
}
