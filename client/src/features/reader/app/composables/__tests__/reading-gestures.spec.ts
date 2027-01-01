import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, type Ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { usePageTap } from '../usePageTap'
import { useReadingInsets, type ReadingInsets } from '../useReadingInsets'

describe('usePageTap', () => {
  function pointer(target: Element, x: number, y: number, timeStamp: number, isPrimary = true) {
    return { target, clientX: x, clientY: y, timeStamp, isPrimary, pointerId: 1 } as unknown as PointerEvent
  }

  const page = document.createElement('div')

  it('answers a short, still touch', () => {
    const onTap = vi.fn<() => void>()
    const tap = usePageTap(onTap)
    tap.onPointerDown(pointer(page, 100, 100, 0))
    tap.onPointerUp(pointer(page, 104, 103, 120))

    expect(onTap).toHaveBeenCalledOnce()
  })

  it('leaves scrolls, long presses, pinches and controls alone', () => {
    const onTap = vi.fn<() => void>()
    const tap = usePageTap(onTap)
    const link = document.createElement('a')
    page.append(link)

    tap.onPointerDown(pointer(page, 100, 100, 0))
    tap.onPointerUp(pointer(page, 100, 160, 120))
    tap.onPointerDown(pointer(page, 100, 100, 0))
    tap.onPointerUp(pointer(page, 100, 100, 900))
    tap.onPointerDown(pointer(page, 100, 100, 0))
    tap.onPointerDown(pointer(page, 200, 100, 10, false))
    tap.onPointerUp(pointer(page, 100, 100, 50))
    tap.onPointerDown(pointer(link, 100, 100, 0))
    tap.onPointerUp(pointer(link, 100, 100, 50))
    tap.onPointerDown(pointer(page, 100, 100, 0))
    tap.onPointerCancel()
    tap.onPointerUp(pointer(page, 100, 100, 50))

    expect(onTap).not.toHaveBeenCalled()
  })

  it('waits while something else wants the touch', () => {
    const onTap = vi.fn<() => void>()
    const tap = usePageTap(onTap, () => false)
    tap.onPointerDown(pointer(page, 100, 100, 0))
    tap.onPointerUp(pointer(page, 100, 100, 50))

    expect(onTap).not.toHaveBeenCalled()
  })
})

describe('useReadingInsets', () => {
  function setInsets(top: number, bottom: number, left = 0) {
    const style = document.documentElement.style
    style.setProperty('--safe-area-inset-top', `${top}px`)
    style.setProperty('--safe-area-inset-bottom', `${bottom}px`)
    style.setProperty('--safe-area-inset-left', `${left}px`)
    style.setProperty('--safe-area-inset-right', '0px')
  }

  function mountInsets() {
    let insets!: Readonly<Ref<ReadingInsets>>
    const wrapper = mount(
      defineComponent({
        setup() {
          insets = useReadingInsets()
          return () => h('div')
        },
      }),
    )
    return { insets, wrapper }
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })

  afterEach(() => {
    vi.useRealTimers()
    document.documentElement.removeAttribute('style')
  })

  it('keeps clear of the cutout but not of bars that come and go', async () => {
    setInsets(48, 24)
    const { insets, wrapper } = mountInsets()
    expect(insets.value).toMatchObject({ top: 48, bottom: 24 })

    setInsets(32, 0)
    await flushPromises()
    expect(insets.value).toMatchObject({ top: 32, bottom: 0 })

    setInsets(48, 24)
    await flushPromises()
    expect(insets.value).toMatchObject({ top: 32, bottom: 0 })
    wrapper.unmount()
  })

  it('waits for insets published after the book opened', async () => {
    const { insets, wrapper } = mountInsets()
    setInsets(36, 0)
    await flushPromises()

    expect(insets.value).toMatchObject({ top: 36, bottom: 0 })
    wrapper.unmount()
  })

  it('starts over when the device turns, whichever comes first', async () => {
    setInsets(32, 0)
    const { insets, wrapper } = mountInsets()

    setInsets(0, 0, 32)
    await flushPromises()
    window.dispatchEvent(new Event('orientationchange'))
    await vi.advanceTimersByTimeAsync(400)
    expect(insets.value).toMatchObject({ top: 0, left: 32 })

    window.dispatchEvent(new Event('orientationchange'))
    setInsets(32, 0)
    await flushPromises()
    await vi.advanceTimersByTimeAsync(400)
    expect(insets.value).toMatchObject({ top: 32, left: 0 })
    wrapper.unmount()
  })

  it('needs no clearance in a browser', () => {
    const { insets, wrapper } = mountInsets()
    expect(insets.value).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
    wrapper.unmount()
  })
})
