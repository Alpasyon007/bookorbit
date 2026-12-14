import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import NativeOidcHandoff from '../NativeOidcHandoff.vue'
import { oidcAppHandoffUrl } from '../oidcHandoff'

const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: {} } })

function storage(entries: Record<string, string> = {}) {
  return { getItem: (key: string) => entries[key] ?? null }
}

afterEach(() => {
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
  vi.restoreAllMocks()
})

describe('oidcAppHandoffUrl', () => {
  it('hands a code without local PKCE data on Android to the app', () => {
    expect(oidcAppHandoffUrl('?code=abc&state=s1', storage(), ANDROID)).toBe('app.bookorbitpp.android://oauth2-callback?code=abc&state=s1')
  })

  it('hands a provider error back too, so the app can show it', () => {
    expect(oidcAppHandoffUrl('?error=access_denied&state=s1', storage(), ANDROID)).toBe(
      'app.bookorbitpp.android://oauth2-callback?error=access_denied&state=s1',
    )
  })

  it('leaves sign-ins this browser started alone', () => {
    expect(oidcAppHandoffUrl('?code=abc&state=s1', storage({ oidc_pkce_s1: '{}' }), ANDROID)).toBeNull()
  })

  it('does nothing off Android, inside the app, or without a state', () => {
    expect(oidcAppHandoffUrl('?code=abc&state=s1', storage(), DESKTOP)).toBeNull()
    expect(oidcAppHandoffUrl('?code=abc', storage(), ANDROID)).toBeNull()
    ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true }
    expect(oidcAppHandoffUrl('?code=abc&state=s1', storage(), ANDROID)).toBeNull()
  })
})

describe('NativeOidcHandoff', () => {
  it('links back to the app from the browser half of an app sign-in', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ANDROID)
    window.history.replaceState(null, '', '/oauth2-callback?code=abc&state=s1')
    const wrapper = mount(NativeOidcHandoff, { global: { plugins: [i18n] } })
    expect(wrapper.get('[data-testid="oidc-app-handoff"] a').attributes('href')).toBe('app.bookorbitpp.android://oauth2-callback?code=abc&state=s1')
  })

  it('renders nothing for an ordinary browser sign-in', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ANDROID)
    window.history.replaceState(null, '', '/oauth2-callback?code=abc&state=s1')
    sessionStorage.setItem('oidc_pkce_s1', '{}')
    const wrapper = mount(NativeOidcHandoff, { global: { plugins: [i18n] } })
    expect(wrapper.find('[data-testid="oidc-app-handoff"]').exists()).toBe(false)
  })
})
