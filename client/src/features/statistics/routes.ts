import type { RouteRecordRaw } from 'vue-router'
import { i18n } from '@/i18n'

const t = i18n.global.t

export const ACTIVITY_ROUTE_NAME = 'statistics-activity'

export const activityRoutes: RouteRecordRaw[] = [
  {
    path: 'statistics/activity',
    name: ACTIVITY_ROUTE_NAME,
    component: () => import('./components/activity/ActivityPage.vue'),
    meta: { titleRow: true, title: () => t('bookorbitpp.activity.title') },
  },
]
