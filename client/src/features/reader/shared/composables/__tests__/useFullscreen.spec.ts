import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import type { Fullscreen, FullscreenOptions } from '../useFullscreen'

const native = vi.hoisted(() => ({
  available: false,
  setImmersiveMode: vi.fn<(immersive: boolean) => Promise<boolean>>(),
}))
vi.mock('@/features/native/system-bars/systemBars', () => ({
  immersiveModeAvailable: () => native.available,
  setImmersiveMode: native.setImmersiveMode,
}))

let useFullscreen: typeof import('../useFullscreen').useFullscreen

function mountReader(options?: FullscreenOptions) {
  let fullscreen!: Fullscreen
  const wrapper = mount(
    defineComponent({
      setup() {
        fullscreen = useFullscreen(undefined, options)
        return () => h('div')
      },
    }),
  )
  return { wrapper, fullscreen }
}

function lastImmersive() {
  return native.setImmersiveMode.mock.lastCall?.[0]
}

beforeEach(async () => {
  vi.resetModules()
  native.available = false
  native.setImmersiveMode.mockReset().mockResolvedValue(true)
  ;({ useFullscreen } = await import('../useFullscreen'))
})

describe('useFullscreen in a browser', () => {
  const documentElement = document.documentElement as { requestFullscreen?: () => Promise<void> }

  afterEach(() => {
    delete (document as { fullscreenEnabled?: boolean }).fullscreenEnabled
    delete (document as { exitFullscreen?: () => Promise<void> }).exitFullscreen
    delete documentElement.requestFullscreen
  })

  it('uses the Fullscreen API and leaves the system bars alone', async () => {
    const requestFullscreen = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true })
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: vi.fn<() => Promise<void>>() })
    documentElement.requestFullscreen = requestFullscreen

    const { wrapper, fullscreen } = mountReader({ controlsVisible: false })
    expect(fullscreen.isFullscreenSupported.value).toBe(true)

    await fullscreen.toggleFullscreen()

    expect(requestFullscreen).toHaveBeenCalledOnce()
    expect(native.setImmersiveMode).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})

describe('useFullscreen in the Android app', () => {
  beforeEach(() => {
    native.available = true
  })

  it('hides the system bars while the reader controls are hidden and shows them with the controls', async () => {
    const controlsVisible = ref(false)
    const { wrapper, fullscreen } = mountReader({ controlsVisible })

    expect(lastImmersive()).toBe(true)
    expect(fullscreen.isFullscreen.value).toBe(true)
    expect(fullscreen.isFullscreenSupported.value).toBe(true)

    controlsVisible.value = true
    await nextTick()
    expect(lastImmersive()).toBe(false)
    expect(fullscreen.isFullscreen.value).toBe(false)

    wrapper.unmount()
  })

  it('shows the bars again when the reader is left', () => {
    const { wrapper } = mountReader({ controlsVisible: false })

    wrapper.unmount()

    expect(native.setImmersiveMode.mock.calls).toEqual([[true], [false]])
  })

  it('keeps the bars hidden after the fullscreen button even while the controls show, until the reader closes', async () => {
    const first = mountReader({ controlsVisible: true })
    expect(native.setImmersiveMode).not.toHaveBeenCalled()

    await first.fullscreen.toggleFullscreen()
    expect(lastImmersive()).toBe(true)
    expect(first.fullscreen.isFullscreen.value).toBe(true)

    await first.fullscreen.toggleFullscreen()
    expect(lastImmersive()).toBe(false)

    await first.fullscreen.enterFullscreen()
    first.wrapper.unmount()
    expect(lastImmersive()).toBe(false)

    const next = mountReader({ controlsVisible: true })
    expect(next.fullscreen.isFullscreen.value).toBe(false)
    next.wrapper.unmount()
  })

  it('keeps the bars hidden while any reader part has its controls hidden', () => {
    const shell = mountReader({ controlsVisible: () => true })
    const comic = mountReader({ controlsVisible: false })
    const header = mountReader()
    expect(header.fullscreen.isFullscreen.value).toBe(true)

    comic.wrapper.unmount()
    expect(lastImmersive()).toBe(false)
    expect(shell.fullscreen.isFullscreen.value).toBe(false)

    header.wrapper.unmount()
    shell.wrapper.unmount()
    expect(native.setImmersiveMode).toHaveBeenCalledTimes(2)
  })
})
