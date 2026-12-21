import { computed, ref, type Ref } from 'vue'

const MIN_ZOOM = 1
const MAX_ZOOM = 6
/** A finger that moved less than this meant to tap. */
const TAP_SLOP = 6

interface Point {
  x: number
  y: number
}

/**
 * Drag, pinch and wheel over a map centred in `size`. The map reaches `extent` units each way and
 * fits at zoom 1; it can be dragged until its edge meets the middle, never out of sight.
 */
export function usePanZoom(size: { width: Ref<number>; height: Ref<number> }, extent: Ref<{ x: number; y: number }>) {
  const zoom = ref(1)
  const offset = ref<Point>({ x: 0, y: 0 })
  const dragged = ref(false)
  const pointers = new Map<number, Point>()
  let start: Point = { x: 0, y: 0 }

  const scale = computed(() => (Math.min(size.width.value / (2 * extent.value.x), size.height.value / (2 * extent.value.y)) || 1) * zoom.value)
  const transform = computed(
    () => `translate(${size.width.value / 2 + offset.value.x} ${size.height.value / 2 + offset.value.y}) scale(${scale.value})`,
  )
  const moved = computed(() => zoom.value !== 1 || offset.value.x !== 0 || offset.value.y !== 0)

  function clampOffset(point: Point): Point {
    const clamp = (value: number, reach: number) => Math.min(reach, Math.max(-reach, value))
    return { x: clamp(point.x, extent.value.x * scale.value), y: clamp(point.y, extent.value.y * scale.value) }
  }

  /** Zooms about a point, given from the map's centre, so what is under the fingers stays there. */
  function zoomAt(point: Point, next: number): void {
    const target = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next))
    const ratio = target / zoom.value
    const { x, y } = offset.value
    zoom.value = target
    offset.value = target === MIN_ZOOM ? { x: 0, y: 0 } : clampOffset({ x: point.x - (point.x - x) * ratio, y: point.y - (point.y - y) * ratio })
  }

  function fromCentre(event: MouseEvent): Point {
    const box = (event.currentTarget as Element).getBoundingClientRect()
    return { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 }
  }

  function handlePointerDown(event: PointerEvent): void {
    const point = fromCentre(event)
    if (pointers.size === 0) {
      dragged.value = false
      start = point
    }
    pointers.set(event.pointerId, point)
  }

  function handlePointerMove(event: PointerEvent): void {
    const before = pointers.get(event.pointerId)
    if (!before) return
    const point = fromCentre(event)
    if (!dragged.value) {
      if (pointers.size === 1 && Math.hypot(point.x - start.x, point.y - start.y) < TAP_SLOP) return
      dragged.value = true
      // Captured only once it is a drag: capture on press would take the tap away from the name under it.
      ;(event.currentTarget as Element).setPointerCapture?.(event.pointerId)
    }
    const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1]
    pointers.set(event.pointerId, point)
    if (!other) {
      offset.value = clampOffset({ x: offset.value.x + point.x - before.x, y: offset.value.y + point.y - before.y })
      return
    }
    const gap = Math.hypot(before.x - other.x, before.y - other.y)
    if (gap > 0)
      zoomAt({ x: (point.x + other.x) / 2, y: (point.y + other.y) / 2 }, (zoom.value * Math.hypot(point.x - other.x, point.y - other.y)) / gap)
  }

  function handlePointerEnd(event: PointerEvent): void {
    pointers.delete(event.pointerId)
  }

  function handleWheel(event: WheelEvent): void {
    zoomAt(fromCentre(event), zoom.value * Math.exp(-event.deltaY * 0.0015))
  }

  /** Centres a point of the map, zoomed in at least to `atLeast`. */
  function focus(x: number, y: number, atLeast: number): void {
    zoom.value = Math.min(MAX_ZOOM, Math.max(zoom.value, atLeast))
    offset.value = clampOffset({ x: -x * scale.value, y: -y * scale.value })
  }

  function reset(): void {
    zoom.value = 1
    offset.value = { x: 0, y: 0 }
  }

  return { zoom, scale, transform, moved, dragged, handlePointerDown, handlePointerMove, handlePointerEnd, handleWheel, focus, reset }
}
