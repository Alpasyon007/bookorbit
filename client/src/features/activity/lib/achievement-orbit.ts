import type { AchievementCategoryGroup, AchievementItem } from '@bookorbit/types'
import { addDays, diffDays } from '@/features/statistics/shared/lib/format'
import { displayId } from '@/features/achievements/lib/achievement-display'
import type { ClosestUnlock } from '@/features/achievements/lib/achievement-showcase'
import type { DisplayItem } from '@/features/achievements/types'

export const ORBIT_SIZE = 360
const CENTRE = ORBIT_SIZE / 2
const OUTER_RADIUS = 164
const INNER_RADIUS = 66
/** Width a letter of a ring's label takes, in the drawing's units. */
const LABEL_LETTER = 6
const LABEL_PADDING = 18

export interface OrbitDot {
  item: AchievementItem
  x: number
  y: number
}

export interface OrbitRing {
  key: string
  radius: number
  label: string
  earned: number
  total: number
  dots: OrbitDot[]
}

/** One ring per category, the fullest outside. Earned medals come first round the ring, from the label on. */
export function achievementOrbit(categories: readonly AchievementCategoryGroup[]): OrbitRing[] {
  const used = categories.filter((category) => category.achievements.length > 0)
  const ordered = [...used].sort((a, b) => b.achievements.length - a.achievements.length)
  const gap = ordered.length > 1 ? (OUTER_RADIUS - INNER_RADIUS) / (ordered.length - 1) : 0
  return ordered.map((category, index) => {
    const radius = OUTER_RADIUS - gap * index
    const label = `${category.label} ${category.earnedCount}/${category.totalCount}`
    const labelAngle = Math.min(Math.PI, (label.length * LABEL_LETTER + LABEL_PADDING) / radius)
    const arc = 2 * Math.PI - labelAngle
    const items = [...category.achievements].sort((a, b) => Number(b.earned) - Number(a.earned) || a.sortOrder - b.sortOrder)
    return {
      key: category.key,
      radius,
      label,
      earned: category.earnedCount,
      total: category.totalCount,
      dots: items.map((item, place) => {
        const angle = -Math.PI / 2 + labelAngle / 2 + ((place + 0.5) / items.length) * arc
        return { item, x: CENTRE + Math.cos(angle) * radius, y: CENTRE + Math.sin(angle) * radius }
      }),
    }
  })
}

/** The set or single medal a tier is shown under, for opening its details. */
export function displayIdOf(items: readonly DisplayItem[], key: string): string | null {
  const found = items.find((item) => (item.type === 'tiered' ? item.tiers.some((tier) => tier.key === key) : item.achievement.key === key))
  return found ? displayId(found) : null
}

/** Further off than this, a date is a guess about a different life. */
const FURTHEST_DAYS = 730

/**
 * The day an achievement should unlock at the pace so far: the server's own estimate where it has
 * one, else the pace since the tier before it. Null when neither says anything.
 */
export function expectedUnlock(unlock: ClosestUnlock, etaDays: number | null, today: string): string | null {
  const days = etaDays ?? paceDays(unlock, today)
  if (days === null || !Number.isFinite(days) || days > FURTHEST_DAYS) return null
  return addDays(today, Math.max(1, Math.ceil(days)))
}

function paceDays({ display, item, current, threshold }: ClosestUnlock, today: string): number | null {
  // A streak only grows by a day a day, and only while it lasts, so its past pace says nothing.
  if (display.type !== 'tiered') return null
  if (display.groupKey === 'streak') return threshold - current
  // The longest book read is a record, not a running count.
  if (display.groupKey === 'long_book') return null
  const before = display.tiers.filter((tier) => tier.earned && (tier.threshold ?? 0) < threshold && tier.awardedAt && tier.key !== item.key)
  const last = before.sort((a, b) => (b.threshold ?? 0) - (a.threshold ?? 0))[0]
  if (!last?.awardedAt || last.threshold === null) return null
  const elapsed = diffDays(last.awardedAt.slice(0, 10), today)
  const gained = current - last.threshold
  if (elapsed < 7 || gained <= 0) return null
  return ((threshold - current) * elapsed) / gained
}

/** How many unlocked in the calendar year of `today`. */
export function earnedInYear(categories: readonly AchievementCategoryGroup[], today: string): number {
  const year = today.slice(0, 4)
  return categories.flatMap((category) => category.achievements).filter((item) => item.earned && item.awardedAt?.startsWith(year)).length
}
