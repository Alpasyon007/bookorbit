import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

const mocks = vi.hoisted(() => ({ retryNow: vi.fn<() => Promise<void>>() }))
const sessionUnreachable = ref(false)
vi.mock('@/features/auth/composables/useSessionBootstrap', () => ({
  useSessionBootstrap: () => ({ unreachable: sessionUnreachable, retryNow: mocks.retryNow }),
}))

import { onServerBack, resetReachabilityForTests } from '../lib/offline-reachability'
import { resetOfflineModeForTests, useOfflineMode } from '../composables/useOfflineMode'

type ReachabilityListener = (event: { reachable: boolean }) => void

function installApp(initial: boolean) {
  let listener: ReachabilityListener = () => {}
  const plugin = {
    get: vi.fn<() => Promise<{ reachable: boolean }>>().mockResolvedValue({ reachable: initial }),
    probe: vi.fn<() => Promise<{ reachable: boolean }>>().mockResolvedValue({ reachable: true }),
    addListener: vi.fn<(event: string, next: ReachabilityListener) => Promise<{ remove: () => Promise<void> }>>(async (_event, next) => {
      listener = next
      return { remove: async () => {} }
    }),
  }
  vi.stubEnv('MODE', 'app')
  ;(window as unknown as Record<string, unknown>).Capacitor = { isNativePlatform: () => true, Plugins: { ServerConfig: plugin } }
  ;(window as unknown as Record<string, unknown>).__BOOKORBITPP__ = { server: 'https://books.example', instanceId: 'i', appVersion: '1' }
  return { plugin, report: (reachable: boolean) => listener({ reachable }) }
}

describe('useOfflineMode', () => {
  beforeEach(() => {
    resetReachabilityForTests()
    resetOfflineModeForTests()
    sessionUnreachable.value = false
    mocks.retryNow.mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    delete (window as unknown as Record<string, unknown>).Capacitor
    delete (window as unknown as Record<string, unknown>).__BOOKORBITPP__
  })

  it("follows the app's reachability reports and checks the session again when the server is back", async () => {
    const app = installApp(false)
    const back = vi.fn<() => void>()
    onServerBack(back)
    const { offline } = useOfflineMode()
    await vi.waitFor(() => expect(offline.value).toBe(true))

    app.report(true)
    await nextTick()

    expect(offline.value).toBe(false)
    expect(back).toHaveBeenCalledOnce()
    expect(mocks.retryNow).toHaveBeenCalledOnce()
  })

  it('goes offline when the session check cannot reach the server', async () => {
    installApp(true)
    const { offline } = useOfflineMode()
    expect(offline.value).toBe(false)

    sessionUnreachable.value = true
    await nextTick()

    expect(offline.value).toBe(true)
  })

  it('is never on in a browser, which has its own reconnect page', async () => {
    const { offline } = useOfflineMode()
    sessionUnreachable.value = true
    await nextTick()

    expect(offline.value).toBe(false)
  })

  it('asks the app to check the server on retry', async () => {
    const app = installApp(false)
    const { retry } = useOfflineMode()

    await retry()

    expect(app.plugin.probe).toHaveBeenCalledOnce()
    expect(mocks.retryNow).toHaveBeenCalled()
  })

  it('lets only offline-capable routes through', () => {
    const { routeWorksOffline } = useOfflineMode()

    expect(routeWorksOffline({ meta: { offlineCapable: true } })).toBe(true)
    expect(routeWorksOffline({ meta: {} })).toBe(false)
  })
})
