import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, reactive } from 'vue'
import { mount } from '@vue/test-utils'
import type { ResolvedTheme } from '@bookorbit/types'
import type { ImmersivePlugin, SystemBarsPlugin } from '../systemBars'

const theme = vi.hoisted(() => ({ store: { resolvedTheme: 'light' as ResolvedTheme } }))
vi.mock('@/stores/theme', () => ({ useThemeStore: () => theme.store }))

type SystemBarsModule = typeof import('../systemBars')
let systemBars: SystemBarsModule

function installApp(plugins: { SystemBars?: SystemBarsPlugin; BookOrbitImmersive?: ImmersivePlugin }) {
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: plugins }
}

function stylePlugin() {
  return { setStyle: vi.fn<SystemBarsPlugin['setStyle']>().mockResolvedValue(undefined) }
}

function mountThemedPage(pageTheme: ResolvedTheme) {
  return mount(
    defineComponent({
      setup() {
        systemBars.useSystemBarsTheme(pageTheme)
        return () => h('div')
      },
    }),
  )
}

beforeEach(async () => {
  vi.resetModules()
  theme.store = reactive({ resolvedTheme: 'light' as ResolvedTheme })
  systemBars = await import('../systemBars')
})

afterEach(() => {
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
})

describe('startSystemBarsSync', () => {
  it('does nothing in a browser', () => {
    expect(() => systemBars.startSystemBarsSync()).not.toThrow()
  })

  it('gives dark icons on a light theme and light icons on a dark one, following theme changes', async () => {
    const plugin = stylePlugin()
    installApp({ SystemBars: plugin })

    systemBars.startSystemBarsSync()
    expect(plugin.setStyle).toHaveBeenLastCalledWith({ style: 'LIGHT' })

    theme.store.resolvedTheme = 'dark'
    await nextTick()
    expect(plugin.setStyle).toHaveBeenLastCalledWith({ style: 'DARK' })
  })

  it('starts only once', () => {
    const plugin = stylePlugin()
    installApp({ SystemBars: plugin })

    systemBars.startSystemBarsSync()
    systemBars.startSystemBarsSync()

    expect(plugin.setStyle).toHaveBeenCalledTimes(1)
  })

  it('survives a shell that refuses the style', async () => {
    installApp({ SystemBars: { setStyle: vi.fn<SystemBarsPlugin['setStyle']>().mockRejectedValue(new Error('nope')) } })

    expect(() => systemBars.startSystemBarsSync()).not.toThrow()
    await nextTick()
  })

  it('lets a page with its own backdrop set the icons while it is mounted', async () => {
    const plugin = stylePlugin()
    installApp({ SystemBars: plugin })
    systemBars.startSystemBarsSync()

    const page = mountThemedPage('dark')
    await nextTick()
    expect(plugin.setStyle).toHaveBeenLastCalledWith({ style: 'DARK' })

    page.unmount()
    await nextTick()
    expect(plugin.setStyle).toHaveBeenLastCalledWith({ style: 'LIGHT' })
  })
})

describe('setImmersiveMode', () => {
  it('reports that a browser cannot hide the bars', async () => {
    expect(systemBars.immersiveModeAvailable()).toBe(false)
    await expect(systemBars.setImmersiveMode(true)).resolves.toBe(false)
  })

  it('asks the app to hide and show the bars', async () => {
    const setImmersive = vi.fn<ImmersivePlugin['setImmersive']>().mockResolvedValue(undefined)
    installApp({ BookOrbitImmersive: { setImmersive } })

    expect(systemBars.immersiveModeAvailable()).toBe(true)
    await expect(systemBars.setImmersiveMode(true)).resolves.toBe(true)
    await systemBars.setImmersiveMode(false)

    expect(setImmersive.mock.calls).toEqual([[{ immersive: true }], [{ immersive: false }]])
  })

  it('reports a refusal from the app', async () => {
    installApp({ BookOrbitImmersive: { setImmersive: vi.fn<ImmersivePlugin['setImmersive']>().mockRejectedValue(new Error('nope')) } })

    await expect(systemBars.setImmersiveMode(true)).resolves.toBe(false)
  })
})
