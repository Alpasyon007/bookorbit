import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import NativeServerSwitch from '../NativeServerSwitch.vue'

const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: {} } })

function installShell(plugin: unknown) {
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { ServerConfig: plugin } }
}

afterEach(() => {
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
})

describe('NativeServerSwitch', () => {
  it('renders nothing in a browser', async () => {
    const wrapper = mount(NativeServerSwitch, { global: { plugins: [i18n] } })
    await flushPromises()
    expect(wrapper.find('[data-testid="native-server"]').exists()).toBe(false)
  })

  it('shows the shell server and returns to the connect screen on change', async () => {
    const change = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    installShell({
      get: vi.fn<() => Promise<{ url: string | null; recent: string[] }>>().mockResolvedValue({ url: 'https://books.example.com', recent: [] }),
      change,
    })
    const wrapper = mount(NativeServerSwitch, { global: { plugins: [i18n] } })
    await flushPromises()
    expect(wrapper.get('[data-testid="native-server"]').text()).toBe('https://books.example.com')
    await wrapper.get('button').trigger('click')
    expect(change).toHaveBeenCalledOnce()
  })

  it('hides itself when the shell cannot report a server', async () => {
    installShell({
      get: vi.fn<() => Promise<{ url: string | null; recent: string[] }>>().mockRejectedValue(new Error('bridge')),
      change: vi.fn<() => Promise<void>>(),
    })
    const wrapper = mount(NativeServerSwitch, { global: { plugins: [i18n] } })
    await flushPromises()
    expect(wrapper.find('[data-testid="native-server"]').exists()).toBe(false)
  })
})
