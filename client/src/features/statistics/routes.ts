import type { RouteRecordRaw } from 'vue-router'
import { i18n } from '@/i18n'
import { isAppShellActive } from '@/features/app-shell/composables/useAppShell'

export const ACTIVITY_ROUTE_NAME = 'statistics-activity'

const t = i18n.global.t

export const activityRoutes: RouteRecordRaw[] = [
  {
    path: 'statistics/activity',
    name: ACTIVITY_ROUTE_NAME,
    component: () => import('@/features/activity/ActivityPage.vue'),
    // The app's page. In a browser the same figures are Statistics' My Reading tab.
    beforeEnter: () => isAppShellActive() || { name: 'statistics', query: { tab: 'user' } },
    meta: { titleRow: true, title: () => t('bookorbitpp.activity.title') },
  },
]
