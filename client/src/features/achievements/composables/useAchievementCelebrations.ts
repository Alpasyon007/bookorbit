import { ref, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'
import type { AchievementCelebrationClaim } from '@bookorbit/types'
import { acknowledgeCelebration, CelebrationRequestError, claimCelebration } from '../api/celebrationsApi'

/** Ambient checks (tab focus) are spaced out; an unlock notification or a dismissal checks at once. */
export const CELEBRATION_CHECK_INTERVAL_MS = 60_000

/**
 * The server keeps a queue of achievements not yet celebrated and hands them out one claim at a time,
 * so a celebration seen on one device is not shown again on another.
 */
export function useAchievementCelebrations(enabled: MaybeRefOrGetter<boolean>) {
  const current = shallowRef<AchievementCelebrationClaim | null>(null)
  const acknowledging = ref(false)
  let unavailable = false
  let lastCheck = Number.NEGATIVE_INFINITY
  let inFlight: Promise<void> | null = null

  async function claim(): Promise<void> {
    try {
      current.value = await claimCelebration()
    } catch (error) {
      if (error instanceof CelebrationRequestError && (error.status === 403 || error.status === 404)) unavailable = true
    }
  }

  function check(force = false): Promise<void> {
    if (inFlight) return inFlight
    if (!toValue(enabled) || unavailable || current.value) return Promise.resolve()
    if (!force && Date.now() - lastCheck < CELEBRATION_CHECK_INTERVAL_MS) return Promise.resolve()
    lastCheck = Date.now()
    inFlight = claim().finally(() => {
      inFlight = null
    })
    return inFlight
  }

  async function acknowledge(): Promise<void> {
    const claimed = current.value
    if (!claimed || acknowledging.value) return
    acknowledging.value = true
    try {
      await acknowledgeCelebration(claimed.claimId)
    } catch {
      // An unacknowledged claim lapses after 15 minutes and the celebration comes back then.
    } finally {
      acknowledging.value = false
      current.value = null
    }
    await check(true)
  }

  return { current, acknowledging, check, acknowledge }
}
