import { effectScope, readonly, ref, watch } from 'vue'
import { onAuthRecovered } from '@/lib/api'
import { useAuth } from '@/features/auth/composables/useAuth'
import { flushOfflineQueue } from '../lib/offline-sync'
import { listQueuedOps, onOfflineQueueChange } from '../lib/offline-queue'
import { offlineUserId, rememberOfflineUser, signedInOfflineUserId } from '../lib/offline-user'

const RETRY_EVERY_MS = 60_000
const AFTER_CHANGE_MS = 3_000

const pendingCount = ref(0)
const syncing = ref(false)
const lastSyncedAt = ref<string | null>(null)

let started = false
let changeTimer: ReturnType<typeof setTimeout> | null = null

async function countPending() {
  try {
    pendingCount.value = (await listQueuedOps(offlineUserId())).length
  } catch {
    pendingCount.value = 0
  }
}

async function syncNow(): Promise<void> {
  if (signedInOfflineUserId() === null || (typeof navigator !== 'undefined' && navigator.onLine === false)) return
  syncing.value = true
  try {
    const summary = await flushOfflineQueue()
    if (summary.sent > 0) lastSyncedAt.value = new Date().toISOString()
  } finally {
    syncing.value = false
    await countPending()
  }
}

function scheduleSoon() {
  if (changeTimer) clearTimeout(changeTimer)
  changeTimer = setTimeout(() => {
    changeTimer = null
    void syncNow()
  }, AFTER_CHANGE_MS)
}

/**
 * Sends writes made offline once the server and the session are back: on sign-in, when the
 * browser reports a connection, after a session recovers, and every minute while any wait.
 * Safe to call from every page that needs it; it starts once.
 */
export function startOfflineSync(): void {
  if (started || typeof window === 'undefined') return
  started = true
  const { user } = useAuth()
  // Detached: the first caller may be a page, and this must outlive it.
  effectScope(true).run(() => {
    watch(
      () => user.value?.id ?? null,
      (id) => {
        rememberOfflineUser(id)
        void countPending()
        if (id !== null) void syncNow()
      },
      { immediate: true },
    )
  })
  window.addEventListener('online', () => void syncNow())
  onAuthRecovered(() => void syncNow())
  onOfflineQueueChange(() => {
    void countPending()
    scheduleSoon()
  })
  setInterval(() => {
    if (pendingCount.value > 0) void syncNow()
  }, RETRY_EVERY_MS)
}

export function useOfflineSync() {
  startOfflineSync()
  return { pendingCount: readonly(pendingCount), syncing: readonly(syncing), lastSyncedAt: readonly(lastSyncedAt), syncNow }
}
