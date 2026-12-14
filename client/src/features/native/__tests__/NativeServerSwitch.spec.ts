import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import NativeServerSwitch from '../NativeServerSwitch.vue'
import type { ServerConfigPlugin } from '../useNativeServer'

const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: {} } })

function installApp(server: string | null, plugin: Partial<ServerConfigPlugin>) {
  vi.stubEnv('MODE', 'app')
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { ServerConfig: plugin } }
  ;(window as unknown as { __BOOKORBITPP__?: unknown }).__BOOKORBITPP__ = { server, instanceId: server ? 'i1' : null, appVersion: '1' }
}

function plugin(recent: string[] = [], select = vi.fn<ServerConfigPlugin['select']>()) {
  return {
    get: vi.fn<ServerConfigPlugin['get']>().mockResolvedValue({ url: null, instanceId: null, reachable: false, recent }),
    select,
    forget: vi.fn<ServerConfigPlugin['forget']>().mockResolvedValue(undefined),
  }
}

function mountSwitch(open = false) {
  return mount(NativeServerSwitch, { props: { open }, global: { plugins: [i18n] } })
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
  delete (window as unknown as { __BOOKORBITPP__?: unknown }).__BOOKORBITPP__
})

describe('NativeServerSwitch', () => {
  it('renders nothing in a browser', async () => {
    const wrapper = mountSwitch()
    await flushPromises()
    expect(wrapper.html()).toBe('<!--v-if-->')
  })

  it('opens the server step at once when the app has no server, offering the last one used', async () => {
    installApp(null, plugin(['https://books.example.com', 'http://192.168.1.20:6262']))
    const wrapper = mountSwitch()
    await flushPromises()

    expect(wrapper.emitted('update:open')).toEqual([[true]])
    expect(wrapper.find('[data-testid="native-server-step"]').exists()).toBe(true)
    expect((wrapper.get('#server-address').element as HTMLInputElement).value).toBe('https://books.example.com')
    expect(wrapper.findAll('[data-testid="native-recent-server"]').map((item) => item.text())).toEqual([
      'https://books.example.com',
      'http://192.168.1.20:6262',
    ])
    expect(wrapper.findAll('button').some((button) => button.text() === 'common.cancel')).toBe(false)
  })

  it('chooses the typed server through the app', async () => {
    vi.stubGlobal('location', { ...window.location, replace: vi.fn<(url: string) => void>() })
    const select = vi.fn<ServerConfigPlugin['select']>().mockResolvedValue({ url: 'https://books.example.com', instanceId: 'i9' })
    installApp(null, plugin([], select))
    const wrapper = mountSwitch()
    await flushPromises()

    await wrapper.get('#server-address').setValue('books.example.com')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(select).toHaveBeenCalledWith({ url: 'https://books.example.com' })
    expect(window.location.replace).toHaveBeenCalledWith('/')
  })

  it('warns about an address without encryption', async () => {
    installApp(null, plugin())
    const wrapper = mountSwitch()
    await flushPromises()
    await wrapper.get('#server-address').setValue('http://192.168.1.20:6262')
    expect(wrapper.text()).toContain('bookorbitpp.nativeApp.server.insecure')
  })

  it('shows why the app could not use the server', async () => {
    const select = vi.fn<ServerConfigPlugin['select']>().mockRejectedValue(new Error('Could not reach the server.'))
    installApp(null, plugin([], select))
    const wrapper = mountSwitch()
    await flushPromises()
    await wrapper.get('#server-address').setValue('books.example.com')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('bookorbitpp.nativeApp.server.errors.failed')
    expect(wrapper.get('[data-testid="native-server-error-detail"]').text()).toBe('Could not reach the server.')
  })

  it('shows the chosen server compactly and opens the step on change', async () => {
    installApp('https://books.example.com', plugin())
    const wrapper = mountSwitch()
    await flushPromises()

    expect(wrapper.get('[data-testid="native-server"]').text()).toBe('https://books.example.com')
    expect(wrapper.find('[data-testid="native-server-step"]').exists()).toBe(false)
    await wrapper.get('[data-testid="native-server-change"]').trigger('click')
    expect(wrapper.emitted('update:open')).toEqual([[true]])
  })

  it('goes back to the chosen server on cancel', async () => {
    installApp('https://books.example.com', plugin())
    const wrapper = mountSwitch(true)
    await flushPromises()

    expect((wrapper.get('#server-address').element as HTMLInputElement).value).toBe('https://books.example.com')
    const cancel = wrapper.findAll('button').find((button) => button.text() === 'common.cancel')
    await cancel?.trigger('click')
    expect(wrapper.emitted('update:open')).toEqual([[false]])
  })
})
