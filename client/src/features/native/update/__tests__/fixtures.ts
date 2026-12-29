import { vi } from 'vitest'
import type { AppPackageRelease } from '@bookorbit/types'
import type { InstalledApp, NativeUpdateProgress } from '../update-plugin'

const KEY = 'b'.repeat(64)

export function packageRelease(change: Partial<AppPackageRelease> = {}): AppPackageRelease {
  return {
    packageName: 'app.bookorbitpp.android',
    versionCode: 3140002,
    versionName: '3.14.0-custom.2',
    minSdk: 26,
    size: 1000,
    sha256: 'a'.repeat(64),
    signerSha256: KEY,
    ...change,
  }
}

export function installedApp(change: Partial<InstalledApp> = {}): InstalledApp {
  return {
    packageName: 'app.bookorbitpp.android',
    versionCode: 3140001,
    versionName: '3.14.0-custom.1',
    signers: [KEY],
    sdk: 35,
    canInstall: true,
    readySha256: null,
    downloading: null,
    ...change,
  }
}

/** The Android side: a download that succeeds leaves the package ready, as the real one does. */
export function fakeAppUpdatePlugin() {
  let app = installedApp()
  const listeners = new Map<string, (event: never) => void>()
  return {
    setApp: (next: InstalledApp) => (app = next),
    emitProgress: (progress: NativeUpdateProgress) => listeners.get('progress')?.(progress as never),
    emitStopped: (code: string) => listeners.get('installStopped')?.({ code } as never),
    state: vi.fn<() => Promise<InstalledApp>>(async () => app),
    download: vi.fn<(release: AppPackageRelease) => Promise<void>>(async (release) => {
      app = { ...app, readySha256: release.sha256 }
    }),
    cancel: vi.fn<() => Promise<void>>(async () => {}),
    install: vi.fn<(release: AppPackageRelease) => Promise<void>>(async () => {}),
    addListener: vi.fn<(event: string, listener: (event: never) => void) => Promise<{ remove(): Promise<void> }>>(async (event, listener) => {
      listeners.set(event, listener)
      return { remove: async () => {} }
    }),
  }
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
