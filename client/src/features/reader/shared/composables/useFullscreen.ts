import { computed, onMounted, onUnmounted, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'
import { immersiveModeAvailable, setImmersiveMode } from '@/features/native/system-bars/systemBars'

export interface FullscreenOptions {
  /**
   * The reader's own controls. In the Android app the system bars hide while these are hidden and come
   * back with them; a swipe from the screen edge shows the bars for a moment in between.
   */
  controlsVisible?: MaybeRefOrGetter<boolean>
}

export interface Fullscreen {
  isFullscreen: Readonly<Ref<boolean>>
  isFullscreenSupported: Readonly<Ref<boolean>>
  enterFullscreen: () => Promise<boolean>
  exitFullscreen: () => Promise<boolean>
  toggleFullscreen: () => Promise<boolean>
}

/**
 * The Android app's WebView turns browser fullscreen down, so there fullscreen means immersive mode.
 * The system bars belong to the window, so every reader part shares this one state.
 */
const immersive = {
  /** The reader's fullscreen button: bars hidden even while the controls show. */
  requested: false,
  controlsHidden: new Set<symbol>(),
  users: 0,
}
const systemBarsHidden = ref(false)

function syncSystemBars() {
  const hidden = immersive.requested || immersive.controlsHidden.size > 0
  if (hidden === systemBarsHidden.value) return
  systemBarsHidden.value = hidden
  void setImmersiveMode(hidden)
}

function useImmersiveFullscreen(controlsVisible: MaybeRefOrGetter<boolean> | undefined): Fullscreen {
  const reader = Symbol('reader')
  immersive.users++

  if (controlsVisible !== undefined) {
    watch(
      () => toValue(controlsVisible),
      (visible) => {
        if (visible) immersive.controlsHidden.delete(reader)
        else immersive.controlsHidden.add(reader)
        syncSystemBars()
      },
      { immediate: true },
    )
  }

  onUnmounted(() => {
    immersive.controlsHidden.delete(reader)
    immersive.users--
    // Leaving the reader always brings the bars back.
    if (immersive.users === 0) immersive.requested = false
    syncSystemBars()
  })

  async function request(hidden: boolean) {
    immersive.requested = hidden
    syncSystemBars()
    return true
  }

  return {
    isFullscreen: computed(() => systemBarsHidden.value),
    isFullscreenSupported: ref(true),
    enterFullscreen: () => request(true),
    exitFullscreen: () => request(false),
    toggleFullscreen: () => request(!systemBarsHidden.value),
  }
}

export function useFullscreen(target: () => Element | null = () => document.documentElement, options: FullscreenOptions = {}): Fullscreen {
  if (immersiveModeAvailable()) return useImmersiveFullscreen(options.controlsVisible)

  const isFullscreen = ref(false)
  const isFullscreenSupported = ref(false)

  function getTarget() {
    if (typeof document === 'undefined') return null
    return target() ?? document.documentElement
  }

  function updateFullscreenState() {
    if (typeof document === 'undefined') return
    const fullscreenTarget = getTarget()
    isFullscreen.value = !!document.fullscreenElement
    isFullscreenSupported.value = !!document.fullscreenEnabled && !!fullscreenTarget?.requestFullscreen && !!document.exitFullscreen
  }

  async function enterFullscreen() {
    const fullscreenTarget = getTarget()
    if (!fullscreenTarget?.requestFullscreen) return false

    try {
      await fullscreenTarget.requestFullscreen()
      return true
    } catch {
      return false
    } finally {
      updateFullscreenState()
    }
  }

  async function exitFullscreen() {
    if (typeof document === 'undefined' || !document.exitFullscreen) return false

    try {
      await document.exitFullscreen()
      return true
    } catch {
      return false
    } finally {
      updateFullscreenState()
    }
  }

  async function toggleFullscreen() {
    if (typeof document === 'undefined') return false
    if (document.fullscreenElement) return exitFullscreen()
    return enterFullscreen()
  }

  onMounted(() => {
    updateFullscreenState()
    document.addEventListener('fullscreenchange', updateFullscreenState)
  })

  onUnmounted(() => {
    document.removeEventListener('fullscreenchange', updateFullscreenState)
  })

  return {
    isFullscreen,
    isFullscreenSupported,
    enterFullscreen,
    exitFullscreen,
    toggleFullscreen,
  }
}
