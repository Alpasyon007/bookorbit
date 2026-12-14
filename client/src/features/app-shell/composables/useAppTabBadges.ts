import { reactive, readonly } from 'vue'
import type { AppTabId } from '../lib/app-tabs'

export interface AppTabBadge {
  /** Shown as a count; leave it out for a plain dot. */
  value?: number
  /** Read to screen readers beside the tab name. */
  label?: string
}

const badges = reactive<Partial<Record<AppTabId, AppTabBadge>>>({})

/** Features mark their tab from wherever they track the work, e.g. Downloads with its running transfers. Null clears it. */
export function setAppTabBadge(tab: AppTabId, badge: AppTabBadge | null): void {
  if (badge) badges[tab] = badge
  else delete badges[tab]
}

export function useAppTabBadges() {
  return readonly(badges)
}
