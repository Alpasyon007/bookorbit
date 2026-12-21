import type { RouteRecordRaw } from 'vue-router'
import { i18n } from '@/i18n'
import { appOnly } from './lib/app-only'
import { APP_MORE_ROUTE_NAME } from './lib/app-tabs'

const t = i18n.global.t

/** Children of the main layout. The More tab's page; in a browser the sidebar reaches the same places. */
export const appShellRoutes: RouteRecordRaw[] = [
  {
    path: 'more',
    name: APP_MORE_ROUTE_NAME,
    component: () => import('./views/MorePage.vue'),
    beforeEnter: appOnly,
    meta: { titleRow: true, title: () => t('bookorbitpp.appShell.more.title') },
  },
]
