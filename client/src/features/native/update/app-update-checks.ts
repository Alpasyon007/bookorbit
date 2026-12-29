import { onScopeDispose } from 'vue'
import { toast } from 'vue-sonner'
import { i18n } from '@/i18n'
import { useAppUpdate } from './useAppUpdate'

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000
const NOTICED_KEY = 'bookorbitpp:app-update-noticed'

/** True the first time this device hears of a version. After that the More tab keeps the reminder. */
function firstNotice(sha256: string): boolean {
  try {
    if (window.localStorage.getItem(NOTICED_KEY) === sha256) return false
    window.localStorage.setItem(NOTICED_KEY, sha256)
    return true
  } catch {
    return false
  }
}

/**
 * Looks for a newer app when the app opens, and again when it comes back after a few hours. It only
 * tells; downloading and installing wait for the user. Call once, from the layout.
 */
export function startAppUpdateChecks(openUpdatePage: () => void): void {
  const { supported, available, release, checkedAt, check } = useAppUpdate()
  if (!supported) return

  async function checkIfDue(): Promise<void> {
    if (checkedAt.value !== null && Date.now() - checkedAt.value < CHECK_INTERVAL_MS) return
    if (!(await check()) || !available.value || !release.value || !firstNotice(release.value.sha256)) return
    toast(i18n.global.t('bookorbitpp.appUpdate.notice', { version: release.value.versionName }), {
      id: 'app-update',
      duration: 10_000,
      action: { label: i18n.global.t('bookorbitpp.appUpdate.view'), onClick: openUpdatePage },
    })
  }

  function handleVisibility() {
    if (document.visibilityState === 'visible') void checkIfDue()
  }

  document.addEventListener('visibilitychange', handleVisibility)
  onScopeDispose(() => document.removeEventListener('visibilitychange', handleVisibility))
  void checkIfDue()
}
