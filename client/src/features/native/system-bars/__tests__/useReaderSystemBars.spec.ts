import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, type MaybeRefOrGetter } from 'vue'
import { mount } from '@vue/test-utils'

const native = vi.hoisted(() => ({
  available: true,
  setImmersiveMode: vi.fn<(immersive: boolean) => Promise<boolean>>(),
}))
vi.mock('../systemBars', () => ({
  immersiveModeAvailable: () => native.available,
  setImmersiveMode: native.setImmersiveMode,
}))

let useReaderSystemBars: typeof import('../useReaderSystemBars').useReaderSystemBars

function mountReader(controlsVisible: MaybeRefOrGetter<boolean>) {
  return mount(
    defineComponent({
      setup() {
        useReaderSystemBars(controlsVisible)
        return () => h('div')
      },
    }),
  )
}

beforeEach(async () => {
  vi.resetModules()
  native.available = true
  native.setImmersiveMode.mockReset().mockResolvedValue(true)
  ;({ useReaderSystemBars } = await import('../useReaderSystemBars'))
})

describe('useReaderSystemBars', () => {
  it('hides the system bars while the reader controls are hidden and shows them with the controls', async () => {
    const controlsVisible = ref(false)
    const wrapper = mountReader(controlsVisible)
    expect(native.setImmersiveMode.mock.calls).toEqual([[true]])

    controlsVisible.value = true
    await nextTick()
    expect(native.setImmersiveMode.mock.calls).toEqual([[true], [false]])
    wrapper.unmount()
  })

  it('shows the bars again when the reader is left', () => {
    mountReader(false).unmount()

    expect(native.setImmersiveMode.mock.calls).toEqual([[true], [false]])
  })

  it('keeps the bars hidden while any reader part has its controls hidden', () => {
    const shell = mountReader(() => true)
    const comic = mountReader(false)
    expect(native.setImmersiveMode.mock.calls).toEqual([[true]])

    shell.unmount()
    expect(native.setImmersiveMode).toHaveBeenCalledOnce()
    comic.unmount()
    expect(native.setImmersiveMode.mock.calls).toEqual([[true], [false]])
  })

  it('leaves a browser alone', () => {
    native.available = false
    mountReader(false).unmount()

    expect(native.setImmersiveMode).not.toHaveBeenCalled()
  })
})
