import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

const mocks = vi.hoisted(() => ({
  flush: vi.fn<() => Promise<{ sent: number; remaining: number; marksChanged: boolean }>>(),
  recovered: [] as Array<() => void>,
}))

vi.mock('@/lib/api', () => ({
  api: vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(),
  onAuthRecovered: (listener: () => void) => {
    mocks.recovered.push(listener)
    return () => {}
  },
}))
const user = ref<{ id: number } | null>(null)
vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user }) }))
vi.mock('../lib/offline-sync', () => ({ flushOfflineQueue: mocks.flush }))

import { createMemoryBackend, setOfflineBackendForTests } from '../lib/offline-db'
import { offlineUserId, signedInOfflineUserId } from '../lib/offline-user'
import { startReachability } from '../lib/offline-reachability'
import { useOfflineSync } from '../composables/useOfflineSync'

describe('useOfflineSync', () => {
  it('remembers the signed-in user and sends waiting writes when the session and connection return', async () => {
    setOfflineBackendForTests(createMemoryBackend())
    mocks.flush.mockResolvedValue({ sent: 1, remaining: 0, marksChanged: false })
    const sync = useOfflineSync()
    expect(mocks.flush).not.toHaveBeenCalled()

    user.value = { id: 12 }
    await nextTick()
    expect(signedInOfflineUserId()).toBe(12)
    expect(mocks.flush).toHaveBeenCalledTimes(1)

    window.dispatchEvent(new Event('online'))
    mocks.recovered.forEach((listener) => listener())
    await vi.waitFor(() => expect(mocks.flush).toHaveBeenCalledTimes(3))
    expect(sync.lastSyncedAt.value).not.toBeNull()

    user.value = null
    await nextTick()
    expect(signedInOfflineUserId()).toBeNull()
    expect(offlineUserId()).toBe(12)
  })

  it('sends waiting writes when the app finds its server again', async () => {
    user.value = { id: 12 }
    await nextTick()
    await vi.waitFor(() => expect(mocks.flush).toHaveBeenCalled())
    mocks.flush.mockClear()
    let report: (event: { reachable: boolean }) => void = () => {}
    const plugin = {
      get: async () => ({ reachable: false }),
      addListener: async (_event: string, listener: (event: { reachable: boolean }) => void) => {
        report = listener
        return { remove: async () => {} }
      },
    }
    ;(window as unknown as Record<string, unknown>).Capacitor = { isNativePlatform: () => true, Plugins: { ServerConfig: plugin } }
    startReachability()
    await vi.waitFor(() => expect(report).not.toBeNull())
    await new Promise((resolve) => setTimeout(resolve, 0))

    report({ reachable: true })

    await vi.waitFor(() => expect(mocks.flush).toHaveBeenCalledTimes(1))
    delete (window as unknown as Record<string, unknown>).Capacitor
  })
})
