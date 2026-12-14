import { shallowRef } from 'vue'

const LAST_USER_KEY = 'bookorbitpp.offline.lastUserId'

// Reactive, so lists filtered by user follow a sign-in that lands after they rendered.
const currentUserId = shallowRef<number | null>(null)

/** Called whenever the signed-in user is known, so offline pages can tell whose downloads to show. */
export function rememberOfflineUser(userId: number | null): void {
  currentUserId.value = userId
  if (userId === null) return
  try {
    localStorage.setItem(LAST_USER_KEY, String(userId))
  } catch {
    // Without storage the offline pages fall back to the session's user only.
  }
}

/** The signed-in user, or offline the last one this device saw. Null before anyone signed in here. */
export function offlineUserId(): number | null {
  if (currentUserId.value !== null) return currentUserId.value
  try {
    const stored = Number(localStorage.getItem(LAST_USER_KEY))
    return Number.isInteger(stored) && stored > 0 ? stored : null
  } catch {
    return null
  }
}

/** The user a server answer is known to belong to; offline writes are only sent back for this one. */
export function signedInOfflineUserId(): number | null {
  return currentUserId.value
}
