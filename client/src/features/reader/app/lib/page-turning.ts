export const PAGE_TURN_STYLES = ['slide', 'fade', 'none'] as const
export type PageTurnStyle = (typeof PAGE_TURN_STYLES)[number]

/** Where a tap turns the page: both sides, everywhere but a strip on top and one side, or nowhere. */
export const TAP_ZONE_LAYOUTS = ['sides', 'forward', 'off'] as const
export type TapZoneLayout = (typeof TAP_ZONE_LAYOUTS)[number]

export type TapAction = 'back' | 'next' | 'controls'

/** One area of the page as percentages of it, for a book read left to right. */
export interface TapZone {
  action: TapAction
  left: number
  top: number
  width: number
  height: number
}

export const TAP_ZONES: Record<TapZoneLayout, readonly TapZone[]> = {
  sides: [
    { action: 'back', left: 0, top: 0, width: 30, height: 100 },
    { action: 'controls', left: 30, top: 0, width: 40, height: 100 },
    { action: 'next', left: 70, top: 0, width: 30, height: 100 },
  ],
  forward: [
    { action: 'controls', left: 0, top: 0, width: 100, height: 20 },
    { action: 'back', left: 0, top: 20, width: 30, height: 80 },
    { action: 'next', left: 30, top: 20, width: 70, height: 80 },
  ],
  off: [{ action: 'controls', left: 0, top: 0, width: 100, height: 100 }],
}

/** What a tap at `x`, `y` (0 to 1 across and down the page) does. Books read right to left mirror the zones. */
export function tapActionAt(layout: TapZoneLayout, x: number, y: number, rtl = false): TapAction {
  const left = (rtl ? 1 - x : x) * 100
  const top = y * 100
  return (
    TAP_ZONES[layout].find((zone) => left >= zone.left && left < zone.left + zone.width && top >= zone.top && top < zone.top + zone.height)?.action ??
    'controls'
  )
}

export function isPageTurnStyle(value: unknown): value is PageTurnStyle {
  return (PAGE_TURN_STYLES as readonly unknown[]).includes(value)
}

export function isTapZoneLayout(value: unknown): value is TapZoneLayout {
  return (TAP_ZONE_LAYOUTS as readonly unknown[]).includes(value)
}
