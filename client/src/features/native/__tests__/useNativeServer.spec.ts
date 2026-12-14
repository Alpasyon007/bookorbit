import { afterEach, describe, expect, it, vi } from 'vitest'
import { isUnencryptedAddress, needsServerChoice, normalizeServerAddress, useNativeServer, type ServerConfigPlugin } from '../useNativeServer'

type Shell = { server: string | null; instanceId?: string | null; plugin?: Partial<ServerConfigPlugin> }

function installApp({ server, instanceId = null, plugin = {} }: Shell) {
  vi.stubEnv('MODE', 'app')
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { ServerConfig: plugin } }
  ;(window as unknown as { __BOOKORBITPP__?: unknown }).__BOOKORBITPP__ = { server, instanceId, appVersion: '1' }
}

function stubLocation() {
  const location = { ...window.location, reload: vi.fn<() => void>(), replace: vi.fn<(url: string) => void>() }
  vi.stubGlobal('location', location)
  return location
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
  delete (window as unknown as { __BOOKORBITPP__?: unknown }).__BOOKORBITPP__
})

describe('normalizeServerAddress', () => {
  it('adds https to a bare host and keeps an explicit scheme and port', () => {
    expect(normalizeServerAddress(' books.example.com ')).toBe('https://books.example.com')
    expect(normalizeServerAddress('http://192.168.1.20:6262')).toBe('http://192.168.1.20:6262')
  })

  it('drops a trailing slash or a pasted page such as the login page', () => {
    expect(normalizeServerAddress('https://books.example.com/')).toBe('https://books.example.com')
    expect(normalizeServerAddress('books.example.com/login')).toBe('https://books.example.com')
  })

  it('refuses what is not a web address', () => {
    expect(normalizeServerAddress('')).toBeNull()
    expect(normalizeServerAddress('ftp://books.example.com')).toBeNull()
    expect(normalizeServerAddress('https://')).toBeNull()
  })

  it('flags an address without encryption', () => {
    expect(isUnencryptedAddress('http://192.168.1.20:6262')).toBe(true)
    expect(isUnencryptedAddress('https://books.example.com')).toBe(false)
    expect(isUnencryptedAddress(null)).toBe(false)
  })
})

describe('needsServerChoice', () => {
  it('is false in a browser', () => {
    expect(needsServerChoice()).toBe(false)
  })

  it('is true in the app until a server is chosen', () => {
    installApp({ server: null })
    expect(needsServerChoice()).toBe(true)
    installApp({ server: 'https://books.example.com' })
    expect(needsServerChoice()).toBe(false)
  })
})

describe('useNativeServer', () => {
  it('is unavailable in a browser', async () => {
    const native = useNativeServer()
    await native.load()
    expect(native.available).toBe(false)
    expect(native.server.value).toBeNull()
  })

  it('lists recent servers other than the current one', async () => {
    const get = vi.fn<ServerConfigPlugin['get']>().mockResolvedValue({
      url: 'https://books.example.com',
      instanceId: 'i1',
      reachable: true,
      recent: ['https://books.example.com', 'http://192.168.1.20:6262'],
    })
    installApp({ server: 'https://books.example.com', plugin: { get } })
    const native = useNativeServer()
    await native.load()
    expect(native.server.value).toBe('https://books.example.com')
    expect(native.recent.value).toEqual(['http://192.168.1.20:6262'])
  })

  it('rejects an address it cannot read without asking the app', async () => {
    const select = vi.fn<ServerConfigPlugin['select']>()
    installApp({ server: null, plugin: { select } })
    const native = useNativeServer()
    expect(await native.connect('   ')).toBe(false)
    expect(native.error.value).toBe('invalid')
    expect(select).not.toHaveBeenCalled()
  })

  it('reloads in place when the same server got a new address', async () => {
    const location = stubLocation()
    const select = vi.fn<ServerConfigPlugin['select']>().mockResolvedValue({ url: 'https://new.example.com', instanceId: 'i1' })
    installApp({ server: 'https://old.example.com', instanceId: 'i1', plugin: { select } })
    const native = useNativeServer()
    expect(await native.connect('new.example.com/')).toBe(true)
    expect(select).toHaveBeenCalledWith({ url: 'https://new.example.com' })
    expect(location.reload).toHaveBeenCalledOnce()
    expect(location.replace).not.toHaveBeenCalled()
  })

  it('starts over at the root for another server', async () => {
    const location = stubLocation()
    const select = vi.fn<ServerConfigPlugin['select']>().mockResolvedValue({ url: 'https://books.example.com', instanceId: 'i2' })
    installApp({ server: null, plugin: { select } })
    const native = useNativeServer()
    await native.connect('books.example.com')
    expect(location.replace).toHaveBeenCalledWith('/')
    expect(native.connecting.value).toBe(true)
  })

  it('keeps the reason the app gave when the server did not answer', async () => {
    const select = vi.fn<ServerConfigPlugin['select']>().mockRejectedValue(new Error('That address did not answer as a BookOrbit server.'))
    installApp({ server: null, plugin: { select } })
    const native = useNativeServer()
    expect(await native.connect('books.example.com')).toBe(false)
    expect(native.error.value).toBe('failed')
    expect(native.errorDetail.value).toBe('That address did not answer as a BookOrbit server.')
    expect(native.connecting.value).toBe(false)
  })

  it('forgets a recent server', async () => {
    const forget = vi.fn<ServerConfigPlugin['forget']>().mockResolvedValue(undefined)
    const get = vi
      .fn<ServerConfigPlugin['get']>()
      .mockResolvedValue({ url: null, instanceId: null, reachable: false, recent: ['https://a.example.com', 'https://b.example.com'] })
    installApp({ server: null, plugin: { get, forget } })
    const native = useNativeServer()
    await native.load()
    await native.forget('https://a.example.com')
    expect(forget).toHaveBeenCalledWith({ url: 'https://a.example.com' })
    expect(native.recent.value).toEqual(['https://b.example.com'])
  })
})
