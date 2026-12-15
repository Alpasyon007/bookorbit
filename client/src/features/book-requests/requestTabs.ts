/** BookOrbit++: which tabs the Requests page offers, kept out of the page so the rules can be tested. */
export const REQUEST_TABS = ['search', 'series', 'mine', 'all'] as const
export type RequestsTab = (typeof REQUEST_TABS)[number]

/** The tabs that are a list of requests. The others are a form and its results. */
export function isRequestListTab(tab: RequestsTab): tab is 'mine' | 'all' {
  return tab === 'mine' || tab === 'all'
}

export interface SeriesTabState {
  /** The custom patch settings have loaded, or failed to and fell back to their defaults. */
  settingsKnown: boolean
  /** Series requests are known to be on, for the instance and for this account. */
  enabled: boolean
  /** The series panel is running a batch, or still has its progress or an error on screen. */
  panelActive: boolean
}

/**
 * Whether `?tab=series` may stand. The route rewrites the tab the moment it stops being available,
 * so a hard load has to survive until the settings arrive, and a batch that is running when the
 * feature is switched off must keep its panel and the partial progress in it.
 */
export function isSeriesTabRoutable({ settingsKnown, enabled, panelActive }: SeriesTabState): boolean {
  return !settingsKnown || enabled || panelActive
}

/**
 * Whether the tab button is drawn. Unknown settings alone do not count, so the button does not
 * flash in and out on an ordinary load; `selected` is the caller's word that it is already in use.
 */
export function isSeriesTabVisible({ enabled, panelActive, selected }: { enabled: boolean; panelActive: boolean; selected: boolean }): boolean {
  return enabled || panelActive || selected
}

function requestTabs(canManage: boolean, series: boolean): RequestsTab[] {
  return REQUEST_TABS.filter((tab) => {
    if (tab === 'series') return series
    if (tab === 'all') return canManage
    return true
  })
}

/** The tabs `?tab=` may name. */
export function routableRequestTabs({ canManage, seriesRoutable }: { canManage: boolean; seriesRoutable: boolean }): RequestsTab[] {
  return requestTabs(canManage, seriesRoutable)
}

/** The tab buttons on screen. */
export function visibleRequestTabs({ canManage, seriesVisible }: { canManage: boolean; seriesVisible: boolean }): RequestsTab[] {
  return requestTabs(canManage, seriesVisible)
}

/**
 * The tab an arrow key, Home or End moves to, wrapping at either end. Null for any other key.
 * The roving tabindex keeps the inactive tabs out of the tab order, so these keys are the only way
 * a keyboard reaches them.
 */
export function requestTabForKey(tabs: readonly RequestsTab[], current: RequestsTab, key: string): RequestsTab | null {
  const index = tabs.indexOf(current)
  if (index < 0) return null
  switch (key) {
    case 'ArrowRight':
      return tabs[(index + 1) % tabs.length] ?? null
    case 'ArrowLeft':
      return tabs[(index - 1 + tabs.length) % tabs.length] ?? null
    case 'Home':
      return tabs[0] ?? null
    case 'End':
      return tabs[tabs.length - 1] ?? null
    default:
      return null
  }
}
