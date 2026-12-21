import type { RouteRecordRaw } from 'vue-router'
import { i18n } from '@/i18n'

const t = i18n.global.t

/**
 * The Scan hub and its four camera modes, as children of the authenticated app layout, so `scan`
 * resolves to `/scan`. The page mode takes `?bookId=` so a book's own page can open it with that
 * book already chosen.
 */
export const cameraScanRoutes: RouteRecordRaw[] = [
  {
    path: 'scan',
    name: 'camera-scan',
    beforeEnter: () => ({ name: 'dashboard' }),
    component: () => import('./views/CameraScanHubView.vue'),
    meta: { titleRow: true, title: () => t('bookorbitpp.cameraScan.titles.hub') },
  },
  {
    path: 'scan/page',
    name: 'camera-scan-page',
    beforeEnter: () => ({ name: 'dashboard' }),
    component: () => import('./views/PageScanView.vue'),
    meta: { titleRow: true, title: () => t('bookorbitpp.cameraScan.titles.page') },
  },
  {
    path: 'scan/cover',
    name: 'camera-scan-cover',
    beforeEnter: () => ({ name: 'dashboard' }),
    component: () => import('./views/CoverScanView.vue'),
    meta: { titleRow: true, title: () => t('bookorbitpp.cameraScan.titles.cover') },
  },
  {
    path: 'scan/shelf',
    name: 'camera-scan-shelf',
    beforeEnter: () => ({ name: 'dashboard' }),
    component: () => import('./views/ShelfScanView.vue'),
    meta: { titleRow: true, title: () => t('bookorbitpp.cameraScan.titles.shelf') },
  },
  {
    path: 'scan/barcode',
    name: 'camera-scan-barcode',
    beforeEnter: () => ({ name: 'dashboard' }),
    component: () => import('./views/BarcodeScanView.vue'),
    meta: { titleRow: true, title: () => t('bookorbitpp.cameraScan.titles.barcode') },
  },
]
