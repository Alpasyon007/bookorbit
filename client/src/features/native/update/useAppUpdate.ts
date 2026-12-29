import { computed, readonly, ref, shallowRef } from 'vue'
import type { AppPackageRelease } from '@bookorbit/types'
import { isBundledApp } from '../net/server-origin'
import { fetchAppRelease } from './update-api'
import { appUpdateFailure, nativeAppUpdate, type AppUpdateFailure, type InstalledApp, type NativeAppUpdatePlugin } from './update-plugin'
import { appUpdateStatus } from './update-status'

export type AppUpdatePhase = 'idle' | 'checking' | 'downloading' | 'installing'

/** Shared, so the page, the More tab and the check at launch see one update. */
const installed = shallowRef<InstalledApp | null>(null)
const release = shallowRef<AppPackageRelease | null>(null)
const checkedAt = ref<number | null>(null)
const phase = ref<AppUpdatePhase>('idle')
const bytesDone = ref(0)
const failure = ref<AppUpdateFailure | null>(null)
const checkFailed = ref(false)
let listening = false

const status = computed(() => (installed.value && checkedAt.value !== null ? appUpdateStatus(installed.value, release.value) : null))
const available = computed(() => status.value === 'available')
const ready = computed(() => available.value && installed.value?.readySha256 === release.value?.sha256)

function plugin(): NativeAppUpdatePlugin | undefined {
  return isBundledApp() ? nativeAppUpdate() : undefined
}

function codeOf(reason: unknown): AppUpdateFailure {
  return appUpdateFailure((reason as { code?: unknown } | null)?.code)
}

async function listen(native: NativeAppUpdatePlugin): Promise<void> {
  if (listening) return
  listening = true
  await native.addListener('progress', (progress) => {
    if (progress.sha256 === release.value?.sha256) bytesDone.value = progress.bytesDone
  })
  await native.addListener('installStopped', (result) => void handleInstallStopped(native, appUpdateFailure(result.code)))
}

/** Android opens no confirmation for an app that is not on screen. */
function whenVisible(): Promise<void> {
  if (document.visibilityState === 'visible') return Promise.resolve()
  return new Promise((resolve) => {
    function handleVisibility() {
      if (document.visibilityState !== 'visible') return
      document.removeEventListener('visibilitychange', handleVisibility)
      resolve()
    }
    document.addEventListener('visibilitychange', handleVisibility)
  })
}

/**
 * Android's installer gives up when it has to send the user to its settings to allow installs. Coming
 * back with the permission means they still want the update, so its confirmation opens once more.
 */
async function handleInstallStopped(native: NativeAppUpdatePlugin, code: AppUpdateFailure): Promise<void> {
  const wasAllowed = installed.value?.canInstall
  await refreshInstalled(native).catch(() => {})
  if (code !== 'CANCELLED' || wasAllowed !== false || !installed.value?.canInstall) {
    failure.value = code
    return
  }
  await whenVisible()
  await install()
}

async function refreshInstalled(native: NativeAppUpdatePlugin): Promise<void> {
  installed.value = await native.state()
}

/** Asks the server which app version it has. True when it answered. */
async function check(): Promise<boolean> {
  const native = plugin()
  if (!native || phase.value !== 'idle') return false
  phase.value = 'checking'
  failure.value = null
  checkFailed.value = false
  try {
    await refreshInstalled(native)
    release.value = await fetchAppRelease()
    checkedAt.value = Date.now()
  } catch {
    checkFailed.value = true
    return false
  } finally {
    phase.value = 'idle'
  }
  // The page was reloaded over a running download: follow it again.
  if (available.value && installed.value?.downloading?.sha256 === release.value?.sha256) void download()
  return true
}

/** True when the checked package is on the device. A download that was cut off continues where it stopped. */
async function download(): Promise<boolean> {
  const native = plugin()
  const wanted = release.value
  if (!native || !wanted || !available.value || phase.value !== 'idle') return false
  if (ready.value) return true
  phase.value = 'downloading'
  failure.value = null
  bytesDone.value = installed.value?.downloading?.bytesDone ?? 0
  try {
    await listen(native)
    await native.download(wanted)
    return true
  } catch (reason) {
    failure.value = codeOf(reason)
    // The server was updated in between: offer what it has now.
    if (failure.value === 'GONE') release.value = await fetchAppRelease().catch(() => release.value)
    return false
  } finally {
    await refreshInstalled(native).catch(() => {})
    phase.value = 'idle'
  }
}

async function cancel(): Promise<void> {
  await plugin()?.cancel()
}

/** Opens Android's own confirmation. When the user accepts it, Android closes the app and replaces it. */
async function install(): Promise<void> {
  const native = plugin()
  const wanted = release.value
  if (!native || !wanted || !ready.value || phase.value !== 'idle') return
  phase.value = 'installing'
  failure.value = null
  try {
    await listen(native)
    await native.install(wanted)
  } catch (reason) {
    failure.value = codeOf(reason)
    await refreshInstalled(native).catch(() => {})
  } finally {
    phase.value = 'idle'
  }
}

export function useAppUpdate() {
  return {
    /** False in a browser and in an app from before this feature. */
    supported: plugin() !== undefined,
    installed: readonly(installed),
    release: readonly(release),
    checkedAt: readonly(checkedAt),
    phase: readonly(phase),
    bytesDone: readonly(bytesDone),
    failure: readonly(failure),
    checkFailed: readonly(checkFailed),
    status,
    available,
    ready,
    check,
    download,
    cancel,
    install,
  }
}

export function resetAppUpdateForTests(): void {
  installed.value = null
  release.value = null
  checkedAt.value = null
  phase.value = 'idle'
  bytesDone.value = 0
  failure.value = null
  checkFailed.value = false
  listening = false
}
