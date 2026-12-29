import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, type EffectScope } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { toast } from 'vue-sonner'
import { startAppUpdateChecks } from '../app-update-checks'
import { resetAppUpdateForTests } from '../useAppUpdate'
import { fakeAppUpdatePlugin, jsonResponse, packageRelease } from './fixtures'

const mocks = vi.hoisted(() => ({ plugin: undefined as unknown, api: vi.fn<(path: string) => Promise<Response>>() }))

vi.mock('vue-sonner', () => ({ toast: vi.fn<(message: string, options: unknown) => void>() }))
vi.mock('@/lib/api', () => ({ api: mocks.api }))
vi.mock('../../net/server-origin', () => ({ isBundledApp: () => true }))
vi.mock('../../platform', () => ({ nativePlugin: () => mocks.plugin }))

describe('startAppUpdateChecks', () => {
  let scope: EffectScope
  let plugin: ReturnType<typeof fakeAppUpdatePlugin>
  const open = vi.fn<() => void>()

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    window.localStorage.clear()
    resetAppUpdateForTests()
    plugin = fakeAppUpdatePlugin()
    mocks.plugin = plugin
    mocks.api.mockReset().mockImplementation(async () => jsonResponse({ release: packageRelease() }))
    vi.mocked(toast).mockClear()
    open.mockClear()
    scope = effectScope()
  })

  afterEach(() => {
    scope.stop()
    vi.useRealTimers()
  })

  async function start() {
    scope.run(() => startAppUpdateChecks(open))
    await flushPromises()
  }

  async function comeBack() {
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
  }

  it('tells about a new version once, and only opens the page when asked', async () => {
    await start()
    expect(toast).toHaveBeenCalledOnce()
    const [message, options] = vi.mocked(toast).mock.calls[0]!
    expect(message).toContain('3.14.0-custom.2')
    expect(open).not.toHaveBeenCalled()
    ;(options as unknown as { action: { onClick: () => void } }).action.onClick()
    expect(open).toHaveBeenCalledOnce()
    expect(plugin.download).not.toHaveBeenCalled()

    vi.setSystemTime(Date.now() + 7 * 60 * 60 * 1000)
    await comeBack()
    expect(mocks.api).toHaveBeenCalledTimes(2)
    expect(toast).toHaveBeenCalledOnce()
  })

  it('does not ask the server every time the app comes back', async () => {
    await start()
    await comeBack()
    expect(mocks.api).toHaveBeenCalledOnce()
  })

  it('asks again on return when the server did not answer, without an error', async () => {
    mocks.api.mockRejectedValueOnce(new Error('offline'))
    await start()
    expect(toast).not.toHaveBeenCalled()
    await comeBack()
    expect(toast).toHaveBeenCalledOnce()
  })

  it('stops with the layout and does nothing where updates are not supported', async () => {
    await start()
    scope.stop()
    vi.setSystemTime(Date.now() + 7 * 60 * 60 * 1000)
    await comeBack()
    expect(mocks.api).toHaveBeenCalledOnce()

    mocks.plugin = undefined
    scope = effectScope()
    resetAppUpdateForTests()
    await start()
    expect(mocks.api).toHaveBeenCalledOnce()
  })
})
