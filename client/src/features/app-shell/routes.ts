import type { RouteRecordRaw } from 'vue-router'
import { i18n } from '@/i18n'
import { appOnly } from './lib/app-only'
import { APP_MORE_ROUTE_NAME, APP_UPDATE_ROUTE_NAME } from './lib/app-tabs'

const t = i18n.global.t

/** Children of the main layout. The More tab's page, where in a browser the sidebar reaches the same places, and the app's own update. */
export const appShellRoutes: RouteRecordRaw[] = [
  {
    path: 'more',
    name: APP_MORE_ROUTE_NAME,
    component: () => import('./views/MorePage.vue'),
    beforeEnter: appOnly,
    meta: { titleRow: true, title: () => t('bookorbitpp.appShell.more.title') },
  },
  {
    path: 'more/update',
    name: APP_UPDATE_ROUTE_NAME,
    component: () => import('@/features/native/update/AppUpdatePage.vue'),
    beforeEnter: appOnly,
    meta: { titleRow: true, offlineCapable: true, title: () => t('bookorbitpp.appUpdate.title') },
  },
]
