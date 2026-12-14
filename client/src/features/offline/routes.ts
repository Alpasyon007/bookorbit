import type { RouteRecordRaw } from 'vue-router'
import { i18n } from '@/i18n'

const t = i18n.global.t

/**
 * Children of the main layout. `offlineCapable` lets the auth guard open the page while the server
 * cannot be reached (see the integration notes for the guard change it needs).
 */
export const offlineRoutes: RouteRecordRaw[] = [
  {
    path: 'downloads',
    name: 'offline-downloads',
    component: () => import('./views/DownloadsView.vue'),
    meta: { titleRow: true, offlineCapable: true, title: () => t('bookorbitpp.offline.title') },
  },
  {
    path: 'downloads/library',
    name: 'offline-library',
    component: () => import('./views/OfflineLibraryView.vue'),
    meta: { titleRow: true, offlineCapable: true, title: () => t('bookorbitpp.offline.library.title') },
  },
]
