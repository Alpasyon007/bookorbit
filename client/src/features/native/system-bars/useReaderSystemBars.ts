import { onUnmounted, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { immersiveModeAvailable, setImmersiveMode } from './systemBars'

/** Reader parts with their controls hidden. The bars belong to the window, so every part shares this set. */
const controlsHidden = new Set<symbol>()
let barsHidden = false

function sync() {
  const hidden = controlsHidden.size > 0
  if (hidden === barsHidden) return
  barsHidden = hidden
  void setImmersiveMode(hidden)
}

/**
 * Hides the Android app's status and navigation bars together with the reader's own controls, so the
 * app reader is always full screen and needs no button for it. Inert in a browser.
 */
export function useReaderSystemBars(controlsVisible: MaybeRefOrGetter<boolean>): void {
  if (!immersiveModeAvailable()) return
  const reader = Symbol('reader')

  watch(
    () => toValue(controlsVisible),
    (visible) => {
      if (visible) controlsHidden.delete(reader)
      else controlsHidden.add(reader)
      sync()
    },
    { immediate: true },
  )

  onUnmounted(() => {
    controlsHidden.delete(reader)
    sync()
  })
}
