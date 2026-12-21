import type { RouteRecordRaw } from 'vue-router'
import { i18n } from '@/i18n'
import { appOnly } from '@/features/app-shell/lib/app-only'
import { YEAR_REVIEW_ROUTE_NAME } from './route-names'

const t = i18n.global.t

export const yearReviewRoutes: RouteRecordRaw[] = [
  {
    path: 'year-review/:year(\\d{4})?',
    name: YEAR_REVIEW_ROUTE_NAME,
    beforeEnter: appOnly,
    component: () => import('./views/YearReviewView.vue'),
    meta: { titleRow: true, title: () => t('bookorbitpp.yearReview.title') },
  },
]
