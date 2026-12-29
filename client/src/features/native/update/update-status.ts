import type { AppPackageRelease } from '@bookorbit/types'
import type { InstalledApp } from './update-plugin'

export type AppUpdateStatus =
  | 'available'
  | 'current'
  /** The server runs an older release than the app. Going back is never offered. */
  | 'appNewer'
  /** An official server, an older one, or one built without an app package. */
  | 'notOffered'
  | 'otherApp'
  | 'otherKey'
  | 'androidTooOld'

/** What the server's package means for this app, decided before anything is downloaded. */
export function appUpdateStatus(installed: InstalledApp, release: AppPackageRelease | null): AppUpdateStatus {
  if (!release) return 'notOffered'
  if (release.packageName !== installed.packageName) return 'otherApp'
  if (release.versionCode === installed.versionCode) return 'current'
  if (release.versionCode < installed.versionCode) return 'appNewer'
  if (!installed.signers.includes(release.signerSha256)) return 'otherKey'
  if (release.minSdk > installed.sdk) return 'androidTooOld'
  return 'available'
}
