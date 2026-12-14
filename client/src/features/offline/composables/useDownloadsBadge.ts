import { computed, effectScope, watch } from 'vue'
import { i18n } from '@/i18n'
import { setAppTabBadge } from '@/features/app-shell/composables/useAppTabBadges'
import { isInFlight } from '../lib/offline-records'
import { useOfflineDownloads } from './useOfflineDownloads'

let started = false

/**
 * Marks the app's Downloads tab with the number of downloads still coming in. Also reads the
 * downloads once at startup, so transfers the app finished while the page was closed show up.
 */
export function startDownloadsBadge(): void {
  if (started) return
  started = true
  // Detached: this lives as long as the app.
  effectScope(true).run(() => {
    const { records } = useOfflineDownloads()
    const running = computed(() => records.value.filter((record) => isInFlight(record.status)).length)
    watch(
      running,
      (count) => {
        setAppTabBadge('downloads', count > 0 ? { value: count, label: i18n.global.t('bookorbitpp.offline.badge', { count }) } : null)
      },
      { immediate: true },
    )
  })
}
