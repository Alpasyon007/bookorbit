import type { RouteRecordRaw } from 'vue-router'
import { i18n } from '@/i18n'
import { appOnly } from '@/features/app-shell/lib/app-only'
import { NOTEBOOK_BOOK_ROUTE, NOTEBOOK_ROUTE } from './lib/notebook-routes'

const t = i18n.global.t

/** Children of the authenticated app layout: `/notebook` and `/book/:bookId/notebook`. */
export const notebookRoutes: RouteRecordRaw[] = [
  {
    path: 'notebook',
    name: NOTEBOOK_ROUTE,
    beforeEnter: appOnly,
    component: () => import('./views/NotebookView.vue'),
    meta: { titleRow: true, title: () => t('bookorbitpp.notebook.title') },
  },
  {
    path: 'book/:bookId/notebook',
    name: NOTEBOOK_BOOK_ROUTE,
    beforeEnter: appOnly,
    component: () => import('./views/BookNotebookView.vue'),
    meta: { titleRow: true, title: () => t('bookorbitpp.notebook.book.title') },
  },
]
