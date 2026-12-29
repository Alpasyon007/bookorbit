import { computed, onScopeDispose, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useSidebarDataSync } from '@/composables/useSidebarDataSync'
import { useSidebarNav, type ResolvedSidebarNavEntry, type SidebarZoneId } from '@/composables/useSidebarNav'
import { SIDEBAR_SECTIONS } from '@/composables/useSidebarSections'
import { followJobsSummary } from '@/features/jobs/composables/useJobsSummary'
import { startAppUpdateChecks } from '@/features/native/update/app-update-checks'
import { useAppUpdate } from '@/features/native/update/useAppUpdate'
import { APP_UPDATE_ROUTE_NAME, TAB_NAV_ENTRY_IDS } from '../lib/app-tabs'
import { setAppTabBadge } from './useAppTabBadges'

export interface MoreNavGroup {
  id: SidebarZoneId
  labelKey: string | null
  entries: ResolvedSidebarNavEntry[]
}

/** Filled by `startAppShellSync`, which owns the request summary while the app shell is mounted. */
const outstandingRequests = shallowRef<() => number>(() => 0)

/**
 * The sidebar's navigation, resolved with the sidebar's own permission and visibility rules, minus
 * the destinations that are tabs. Collections and Smart Scopes, list sections in the sidebar, join
 * Browse as links to their index pages.
 */
export function useAppShellNav() {
  const { t } = useI18n()
  const route = useRoute()
  const { zones, jobsAllowed } = useSidebarNav(() => outstandingRequests.value())
  const { available: updateAvailable } = useAppUpdate()

  const listIndexEntries = computed<ResolvedSidebarNavEntry[]>(() =>
    SIDEBAR_SECTIONS.filter((section) => section.kind !== 'library' && section.indexRouteName).map((section) => ({
      id: section.id,
      label: t(section.copy.label),
      icon: section.icon,
      to: { name: section.indexRouteName },
      isActive: route.name === section.indexRouteName || route.name === section.routeName,
      badge: null,
      signal: null,
      returnsWithWork: false,
    })),
  )

  const groups = computed<MoreNavGroup[]>(() =>
    zones.value
      .map((zone) => {
        const entries = zone.entries.filter((entry) => !TAB_NAV_ENTRY_IDS.has(entry.id))
        return { id: zone.id, labelKey: zone.labelKey, entries: zone.id === 'browse' ? [...entries, ...listIndexEntries.value] : entries }
      })
      .filter((group) => group.entries.length > 0),
  )

  /** Work waiting on the user (dock files, requests, jobs, a newer app): what the More tab's badge counts. */
  const attention = computed(() =>
    groups.value
      .flatMap((group) => group.entries)
      .reduce((sum, entry) => sum + (entry.badge?.tone === 'accent' ? entry.badge.value : 0), updateAvailable.value ? 1 : 0),
  )

  return { groups, attention, jobsAllowed }
}

/**
 * Keeps what the sidebar would have kept current while the app shell replaces it: the lists and
 * badges it syncs, the jobs summary, and the More tab's badge. It also looks for a newer app. Call
 * once, from the layout.
 */
export function startAppShellSync(): void {
  const { t } = useI18n()
  const router = useRouter()
  startAppUpdateChecks(() => void router.push({ name: APP_UPDATE_ROUTE_NAME }))
  const { outstandingRequestTotal } = useSidebarDataSync()
  outstandingRequests.value = () => outstandingRequestTotal.value
  const { attention, jobsAllowed } = useAppShellNav()

  let stopJobsSummary: (() => void) | null = null
  watch(
    jobsAllowed,
    (allowed) => {
      if (allowed && !stopJobsSummary) stopJobsSummary = followJobsSummary()
      if (!allowed && stopJobsSummary) {
        stopJobsSummary()
        stopJobsSummary = null
      }
    },
    { immediate: true },
  )

  watch(
    attention,
    (count) => setAppTabBadge('more', count > 0 ? { value: count, label: t('bookorbitpp.appShell.more.attention', { count }) } : null),
    { immediate: true },
  )

  onScopeDispose(() => {
    stopJobsSummary?.()
    setAppTabBadge('more', null)
    outstandingRequests.value = () => 0
  })
}
