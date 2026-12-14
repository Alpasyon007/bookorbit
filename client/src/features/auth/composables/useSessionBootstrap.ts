import { readonly, ref } from 'vue'
import { needsServerChoice } from '@/features/native/useNativeServer'
import { isBundledApp } from '@/features/native/net/server-origin'
import { useAuth } from './useAuth'
import { useLoginOptions } from './useLoginOptions'
import { useSetupStatus } from './useSetupStatus'

const RETRY_BASE_DELAY_MS = 1_000
const RETRY_MAX_DELAY_MS = 10_000
/** How long the Android app waits for its server before opening from downloads instead. */
export const APP_FIRST_ANSWER_MS = 1_500

const unreachable = ref(false)
let checking = false
let resolved: Promise<void> = Promise.resolve()
let markResolved: (() => void) | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
let failedRetries = 0

/** True once the server has answered, whatever the answer was. */
async function askServer(): Promise<boolean> {
  const { fetchSetupStatus, needsSetup } = useSetupStatus()
  try {
    await Promise.all([fetchSetupStatus(), useLoginOptions().fetchLoginOptions()])
  } catch {
    // The session check below decides whether the server is there at all.
  }
  if (needsSetup.value === true) return true
  return (await useAuth().init()) !== 'unreachable'
}

function scheduleRetry(): void {
  const delay = Math.min(RETRY_BASE_DELAY_MS * 2 ** failedRetries, RETRY_MAX_DELAY_MS)
  failedRetries += 1
  retryTimer = setTimeout(() => void retryNow(), delay)
}

async function retryNow(): Promise<void> {
  if (!unreachable.value || checking) return
  if (retryTimer !== null) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
  checking = true
  const answered = await askServer().catch(() => false)
  checking = false
  if (!answered) {
    scheduleRetry()
    return
  }
  unreachable.value = false
  markResolved?.()
  markResolved = null
}

/**
 * Settles setup status and the session before the router's first decision. When the server cannot be
 * reached (a restart, a dropped connection) the session is unknown rather than absent, so this keeps
 * asking in the background and the auth guard waits, instead of sending a signed-in reader to sign in.
 */
export async function bootstrapSession(): Promise<void> {
  // BookOrbit++: an app with no server yet is signed out, not waiting for one; its login page asks for it.
  if (needsServerChoice()) return
  const asking = askServer().catch(() => false)
  // BookOrbit++: the app opens from its own storage. Away from home a LAN address only fails after a
  // connect timeout, so the app shows its offline pages first and lets the late answer switch back.
  const answered = isBundledApp() ? await Promise.race([asking, wait(APP_FIRST_ANSWER_MS).then(() => null)]) : await asking
  if (answered === true) return
  unreachable.value = true
  resolved = new Promise((resolve) => {
    markResolved = resolve
  })
  if (answered === null) {
    checking = true
    void asking.then(settleLateAnswer)
    return
  }
  scheduleRetry()
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function settleLateAnswer(answered: boolean): void {
  checking = false
  if (!answered) {
    scheduleRetry()
    return
  }
  unreachable.value = false
  markResolved?.()
  markResolved = null
}

/** Settles once the server has said whether there is a session. */
export function whenSessionResolved(): Promise<void> {
  return resolved
}

export function useSessionBootstrap() {
  return { unreachable: readonly(unreachable), retryNow }
}
