import type { RouteRecordRaw } from 'vue-router'
import { i18n } from '@/i18n'
import { YEAR_REVIEW_ROUTE_NAME } from './route-names'

const t = i18n.global.t

export const yearReviewRoutes: RouteRecordRaw[] = [
  {
    path: 'year-review/:year(\\d{4})?',
    name: YEAR_REVIEW_ROUTE_NAME,
    beforeEnter: () => ({ name: 'dashboard' }),
    component: () => import('./views/YearReviewView.vue'),
    meta: { titleRow: true, title: () => t('bookorbitpp.yearReview.title') },
  },
]
