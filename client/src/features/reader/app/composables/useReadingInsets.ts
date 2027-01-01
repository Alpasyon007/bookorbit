import { onMounted, ref, type Ref } from 'vue'
import { useEventListener, useMutationObserver, useTimeoutFn } from '@vueuse/core'

const EDGES = ['top', 'right', 'bottom', 'left'] as const
/** Long enough for the shell to publish the rotated screen's insets, whichever side of the event they land. */
const ROTATION_SETTLE_MS = 400

export type ReadingInsets = Record<(typeof EDGES)[number], number>

/** Null until the shell has published the inset, which a book opened straight from the widget can beat. */
function readInset(edge: string): number | null {
  const value = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--safe-area-inset-${edge}`))
  return Number.isFinite(value) ? Math.max(0, value) : null
}

/**
 * The screen edges the text has to clear while reading: the camera cutout, not the system bars, which
 * hide with the controls. The app publishes one inset that grows when the bars come back, so the
 * smallest one seen is kept. Following it would lay the whole page out again on every tap.
 */
export function useReadingInsets(): Readonly<Ref<ReadingInsets>> {
  const insets = ref<ReadingInsets>({ top: 0, right: 0, bottom: 0, left: 0 })
  let measured = false

  function measure() {
    const next = { ...insets.value }
    for (const edge of EDGES) {
      const value = readInset(edge)
      if (value === null) return
      next[edge] = measured ? Math.min(value, insets.value[edge]) : value
    }
    measured = true
    if (EDGES.some((edge) => next[edge] !== insets.value[edge])) insets.value = next
  }

  const settled = useTimeoutFn(measure, ROTATION_SETTLE_MS, { immediate: false })

  // Turning the device moves the cutout to another edge, so the smallest insets start over.
  function onRotate() {
    measured = false
    settled.start()
  }

  onMounted(measure)
  useMutationObserver(document.documentElement, measure, { attributes: true, attributeFilter: ['style'] })
  useEventListener(window, 'orientationchange', onRotate)

  return insets
}
