const TAP_MAX_MOVE_PX = 10
const TAP_MAX_MS = 400
const CONTROLS = 'a, button, input, textarea, select, [role="button"], [role="menu"], [role="dialog"]'

/** Tells a still, short touch on the page from a scroll, a long press or a press on something with its own use. */
export function usePageTap(onTap: (event: PointerEvent) => void, canTap: () => boolean = () => true) {
  let start: { id: number; x: number; y: number; at: number } | null = null

  function onPointerDown(event: PointerEvent) {
    const onControl = event.target instanceof Element && event.target.closest(CONTROLS) !== null
    // A second finger makes it a pinch, which ends the tap as well.
    start = event.isPrimary && !onControl && canTap() ? { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp } : null
  }

  function onPointerUp(event: PointerEvent) {
    const from = start
    start = null
    if (!from || event.pointerId !== from.id || event.timeStamp - from.at > TAP_MAX_MS) return
    if (Math.hypot(event.clientX - from.x, event.clientY - from.y) <= TAP_MAX_MOVE_PX) onTap(event)
  }

  function onPointerCancel() {
    start = null
  }

  return { onPointerDown, onPointerUp, onPointerCancel }
}
