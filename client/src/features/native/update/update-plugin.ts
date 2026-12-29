import type { AppPackageRelease } from '@bookorbit/types'
import { nativePlugin } from '../platform'

/**
 * The Android app's `BookOrbitAppUpdate` plugin. It downloads the package this server offers, checks
 * its digest, app id, version and signing key, and hands it to Android's installer. An app from
 * before this plugin, and a browser, have none.
 */
export const APP_UPDATE_PLUGIN = 'BookOrbitAppUpdate'

/** Why a download or an install stopped: `UpdateFailure` in the Android app. */
export const APP_UPDATE_FAILURES = [
  'INVALID',
  'BUSY',
  'CANCELLED',
  'UNREACHABLE',
  'SIGNED_OUT',
  'GONE',
  'SERVER_ERROR',
  'STORAGE',
  'CORRUPT',
  'OTHER_APP',
  'OTHER_KEY',
  'NOT_NEWER',
  'ANDROID_TOO_OLD',
  'BLOCKED',
  'FAILED',
] as const

export type AppUpdateFailure = (typeof APP_UPDATE_FAILURES)[number]

export interface NativeUpdateProgress {
  sha256: string
  bytesDone: number
  bytesTotal: number
}

export interface InstalledApp {
  packageName: string
  versionCode: number
  versionName: string
  /** SHA-256 of each certificate the installed app is signed with. */
  signers: string[]
  /** Android API level of this device. */
  sdk: number
  /** Whether Android already lets this app install packages; otherwise it asks the first time. */
  canInstall: boolean
  /** The downloaded and checked package waiting to be installed, by digest. */
  readySha256: string | null
  downloading: NativeUpdateProgress | null
}

interface ListenerHandle {
  remove(): Promise<void>
}

export interface NativeAppUpdatePlugin {
  state(): Promise<InstalledApp>
  /** Resolves once the package is on the device and checked. Asking for the one already downloading joins it. */
  download(release: AppPackageRelease): Promise<void>
  cancel(): Promise<void>
  /** Resolves when Android shows its confirmation. `installStopped` follows if it ends without installing. */
  install(release: AppPackageRelease): Promise<void>
  addListener(event: 'progress', listener: (progress: NativeUpdateProgress) => void): Promise<ListenerHandle>
  addListener(event: 'installStopped', listener: (result: { code: string }) => void): Promise<ListenerHandle>
}

export function nativeAppUpdate(): NativeAppUpdatePlugin | undefined {
  return nativePlugin<NativeAppUpdatePlugin>(APP_UPDATE_PLUGIN)
}

export function appUpdateFailure(code: unknown): AppUpdateFailure {
  return APP_UPDATE_FAILURES.find((known) => known === code) ?? 'FAILED'
}
