import type { Component } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { Download, House, LayoutGrid, LibraryBig, Search } from '@lucide/vue'
import { SIDEBAR_NAV_REGISTRY } from '@/composables/useSidebarNav'
import { SIDEBAR_SECTIONS } from '@/composables/useSidebarSections'

declare module 'vue-router' {
  interface RouteMeta {
    /** BookOrbit++ app: `false` hides the bottom tab bar on this route, for full-screen pages. */
    appTabBar?: boolean
  }
}

export const APP_MORE_ROUTE_NAME = 'app-more'
export const APP_UPDATE_ROUTE_NAME = 'app-update'

export type AppTabId = 'home' | 'library' | 'search' | 'downloads' | 'more'

export interface AppTab {
  id: AppTabId
  labelKey: string
  icon: Component
  /** The tab's top-level page. Search has none: it opens the search palette instead. */
  rootName: string | null
}

export const HOME_ROOT_NAME = 'dashboard'

export const APP_TABS: readonly AppTab[] = [
  { id: 'home', labelKey: 'bookorbitpp.appShell.tabs.home', icon: House, rootName: HOME_ROOT_NAME },
  { id: 'library', labelKey: 'bookorbitpp.appShell.tabs.library', icon: LibraryBig, rootName: 'libraries' },
  { id: 'search', labelKey: 'common.search', icon: Search, rootName: null },
  { id: 'downloads', labelKey: 'bookorbitpp.offline.title', icon: Download, rootName: 'offline-downloads' },
  { id: 'more', labelKey: 'bookorbitpp.appShell.tabs.more', icon: LayoutGrid, rootName: APP_MORE_ROUTE_NAME },
]

const TAB_ROOT_NAMES: ReadonlySet<string> = new Set(APP_TABS.flatMap((tab) => (tab.rootName ? [tab.rootName] : [])))

/** Sidebar entries that became tabs, so the More page does not list them twice. */
export const TAB_NAV_ENTRY_IDS: ReadonlySet<string> = new Set(['dashboard', 'offline-downloads'])

/** Readers and the signed-out pages already sit outside the main layout; listed so the bar never shows there. */
const TAB_BAR_HIDDEN_ROUTE_NAMES: ReadonlySet<string> = new Set([
  'reader',
  'login',
  'register',
  'setup',
  'forgot-password',
  'reset-password',
  'oidc-callback',
  'magic-link-login',
])

const libraryListRoutes = SIDEBAR_SECTIONS.filter((section) => section.kind === 'library').flatMap((section) => [
  section.routeName,
  ...(section.indexRouteName ? [section.indexRouteName] : []),
])
const otherListRoutes = SIDEBAR_SECTIONS.filter((section) => section.kind !== 'library').flatMap((section) => [
  section.routeName,
  ...(section.indexRouteName ? [section.indexRouteName] : []),
])

const TAB_ROUTE_NAMES: Record<Exclude<AppTabId, 'search'>, ReadonlySet<string>> = {
  home: new Set(['dashboard']),
  library: new Set(libraryListRoutes),
  downloads: new Set(['offline-downloads', 'offline-library']),
  more: new Set([APP_MORE_ROUTE_NAME, APP_UPDATE_ROUTE_NAME, 'whats-new', ...otherListRoutes]),
}

function routeName(route: Pick<RouteLocationNormalizedLoaded, 'name'>): string {
  return typeof route.name === 'string' ? route.name : ''
}

/**
 * The tab a page belongs to, or null for pages any tab can open (a book, say), which keep the tab
 * they were opened from. Everything the More page lists counts as More, matched the way the sidebar
 * marks its own rows active.
 */
export function tabForRoute(route: RouteLocationNormalizedLoaded): AppTabId | null {
  const name = routeName(route)
  for (const [tab, names] of Object.entries(TAB_ROUTE_NAMES) as [AppTabId, ReadonlySet<string>][]) {
    if (names.has(name)) return tab
  }
  if (name.startsWith('settings-')) return 'more'
  if (SIDEBAR_NAV_REGISTRY.some((entry) => !TAB_NAV_ENTRY_IDS.has(entry.id) && entry.isActive(route))) return 'more'
  return null
}

export function isTabRootRoute(route: Pick<RouteLocationNormalizedLoaded, 'name'>): boolean {
  return TAB_ROOT_NAMES.has(routeName(route))
}

export function isTabBarHidden(route: RouteLocationNormalizedLoaded): boolean {
  if (route.meta.public === true || route.meta.appTabBar === false) return true
  return TAB_BAR_HIDDEN_ROUTE_NAMES.has(routeName(route))
}

export type TabNavigation = 'scroll-top' | 'back' | 'replace' | 'push'

/**
 * How a tab tap moves through history so the system back button behaves like a native app: Home
 * stays at the bottom of the stack, hopping between other tab roots replaces instead of piling up,
 * and returning to the page right behind this one steps back rather than adding a copy of it.
 */
export function tabNavigation(options: {
  currentName: string
  currentPath: string
  targetName: string
  targetPath: string
  backPath: string | null
}): TabNavigation {
  if (options.currentPath === options.targetPath) return 'scroll-top'
  if (options.backPath === options.targetPath) return 'back'
  if (options.currentName !== HOME_ROOT_NAME && TAB_ROOT_NAMES.has(options.currentName)) return 'replace'
  return 'push'
}
