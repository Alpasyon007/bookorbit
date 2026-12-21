import type { RouteRecordRaw } from 'vue-router'

export const ACTIVITY_ROUTE_NAME = 'statistics-activity'

export const activityRoutes: RouteRecordRaw[] = [
  { path: 'statistics/activity', name: ACTIVITY_ROUTE_NAME, redirect: { name: 'statistics', query: { tab: 'user' } } },
]
