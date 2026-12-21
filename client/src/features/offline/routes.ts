import type { RouteRecordRaw } from 'vue-router'
import { appOnly } from '@/features/app-shell/lib/app-only'
import { i18n } from '@/i18n'

const t = i18n.global.t

/**
 * Children of the main layout, for the Android app only. `offlineCapable` marks the pages it opens
 * while the server cannot be reached.
 */
export const offlineRoutes: RouteRecordRaw[] = [
  {
    path: 'downloads',
    name: 'offline-downloads',
    component: () => import('./views/DownloadsView.vue'),
    beforeEnter: appOnly,
    meta: { titleRow: true, offlineCapable: true, title: () => t('bookorbitpp.offline.title') },
  },
  {
    path: 'downloads/library',
    name: 'offline-library',
    component: () => import('./views/OfflineLibraryView.vue'),
    beforeEnter: appOnly,
    meta: { titleRow: true, offlineCapable: true, title: () => t('bookorbitpp.offline.library.title') },
  },
]
