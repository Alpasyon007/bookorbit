import type { AchievementCelebrationClaim } from '@bookorbit/types'
import { api } from '@/lib/api'

export class CelebrationRequestError extends Error {
  constructor(readonly status: number) {
    super(`Achievement celebration request failed: ${status}`)
    this.name = 'CelebrationRequestError'
  }
}

/** Reserves the oldest uncelebrated achievement for 15 minutes; null when there is none. */
export async function claimCelebration(): Promise<AchievementCelebrationClaim | null> {
  const res = await api('/api/v1/achievements/celebrations/claim', { method: 'POST' })
  if (!res.ok) throw new CelebrationRequestError(res.status)
  const body = await res.text()
  return body ? (JSON.parse(body) as AchievementCelebrationClaim | null) : null
}

export async function acknowledgeCelebration(claimId: string): Promise<void> {
  const res = await api(`/api/v1/achievements/celebrations/${encodeURIComponent(claimId)}/acknowledge`, { method: 'POST' })
  if (!res.ok) throw new CelebrationRequestError(res.status)
}
