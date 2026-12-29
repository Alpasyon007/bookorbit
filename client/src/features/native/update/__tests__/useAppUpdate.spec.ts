import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { resetAppUpdateForTests, useAppUpdate } from '../useAppUpdate'
import { fakeAppUpdatePlugin, installedApp, jsonResponse, packageRelease } from './fixtures'

const mocks = vi.hoisted(() => ({
  bundled: true,
  plugin: undefined as unknown,
  api: vi.fn<(path: string) => Promise<Response>>(),
}))

vi.mock('@/lib/api', () => ({ api: mocks.api }))
vi.mock('../../net/server-origin', () => ({ isBundledApp: () => mocks.bundled }))
vi.mock('../../platform', () => ({ nativePlugin: () => mocks.plugin }))

describe('useAppUpdate', () => {
  let plugin: ReturnType<typeof fakeAppUpdatePlugin>

  beforeEach(() => {
    resetAppUpdateForTests()
    plugin = fakeAppUpdatePlugin()
    mocks.bundled = true
    mocks.plugin = plugin
    mocks.api.mockReset().mockImplementation(async () => jsonResponse({ release: packageRelease() }))
  })

  it('stays out of the website and of an app from before this feature', async () => {
    mocks.bundled = false
    expect(useAppUpdate().supported).toBe(false)
    expect(await useAppUpdate().check()).toBe(false)
    mocks.bundled = true
    mocks.plugin = undefined
    expect(useAppUpdate().supported).toBe(false)
    expect(mocks.api).not.toHaveBeenCalled()
  })

  it('finds a newer version without downloading it', async () => {
    const update = useAppUpdate()
    expect(await update.check()).toBe(true)
    expect(mocks.api).toHaveBeenCalledWith('/api/v1/bookorbitpp/app-update')
    expect(update.available.value).toBe(true)
    expect(update.ready.value).toBe(false)
    expect(plugin.download).not.toHaveBeenCalled()
    expect(plugin.install).not.toHaveBeenCalled()
  })

  it('reads a server without the route as one that offers nothing', async () => {
    mocks.api.mockResolvedValue(jsonResponse({}, 404))
    const update = useAppUpdate()
    expect(await update.check()).toBe(true)
    expect(update.status.value).toBe('notOffered')
    expect(update.checkFailed.value).toBe(false)
  })

  it('keeps showing the installed version when the check fails', async () => {
    mocks.api.mockRejectedValue(new Error('offline'))
    const update = useAppUpdate()
    expect(await update.check()).toBe(false)
    expect(update.checkFailed.value).toBe(true)
    expect(update.installed.value?.versionName).toBe('3.14.0-custom.1')
    expect(update.status.value).toBeNull()

    mocks.api.mockResolvedValue(jsonResponse({}, 500))
    expect(await update.check()).toBe(false)
  })

  it('downloads with progress, then waits to be told to install', async () => {
    let finish = () => {}
    plugin.download.mockImplementation(
      (release) =>
        new Promise((resolve) => {
          finish = () => {
            plugin.setApp(installedApp({ readySha256: release.sha256 }))
            resolve()
          }
        }),
    )
    const update = useAppUpdate()
    await update.check()
    const downloaded = update.download()
    await flushPromises()
    expect(update.phase.value).toBe('downloading')
    plugin.emitProgress({ sha256: 'f'.repeat(64), bytesDone: 999, bytesTotal: 1000 })
    expect(update.bytesDone.value).toBe(0)
    plugin.emitProgress({ sha256: 'a'.repeat(64), bytesDone: 400, bytesTotal: 1000 })
    expect(update.bytesDone.value).toBe(400)

    finish()
    expect(await downloaded).toBe(true)
    expect(update.ready.value).toBe(true)
    expect(plugin.install).not.toHaveBeenCalled()

    await update.install()
    expect(plugin.install).toHaveBeenCalledWith(packageRelease())
  })

  it('does not download again what is already checked and waiting', async () => {
    plugin.setApp(installedApp({ readySha256: 'a'.repeat(64) }))
    const update = useAppUpdate()
    await update.check()
    expect(await update.download()).toBe(true)
    expect(plugin.download).not.toHaveBeenCalled()
  })

  it('never downloads or installs what is not an update', async () => {
    mocks.api.mockResolvedValue(jsonResponse({ release: packageRelease({ versionCode: 3130002 }) }))
    plugin.setApp(installedApp({ readySha256: 'a'.repeat(64) }))
    const update = useAppUpdate()
    await update.check()
    expect(await update.download()).toBe(false)
    await update.install()
    expect(plugin.download).not.toHaveBeenCalled()
    expect(plugin.install).not.toHaveBeenCalled()
  })

  it('says why a download stopped and lets it be tried again', async () => {
    plugin.download.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'UNREACHABLE' }))
    const update = useAppUpdate()
    await update.check()
    expect(await update.download()).toBe(false)
    expect(update.failure.value).toBe('UNREACHABLE')
    expect(update.phase.value).toBe('idle')
    expect(await update.download()).toBe(true)
    expect(update.failure.value).toBeNull()
  })

  it('offers what the server has now when it was updated in between', async () => {
    plugin.download.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'GONE' }))
    const update = useAppUpdate()
    await update.check()
    mocks.api.mockResolvedValue(jsonResponse({ release: packageRelease({ versionCode: 3140003, sha256: 'c'.repeat(64) }) }))
    await update.download()
    expect(update.failure.value).toBe('GONE')
    expect(update.release.value?.versionCode).toBe(3140003)
    expect(update.available.value).toBe(true)
  })

  it('keeps the download when the user declines the installer', async () => {
    const update = useAppUpdate()
    await update.check()
    await update.download()
    await update.install()
    plugin.emitStopped('CANCELLED')
    await flushPromises()
    expect(update.failure.value).toBe('CANCELLED')
    expect(update.ready.value).toBe(true)
  })

  it('asks once more after the user went to allow installs, but not when they did not', async () => {
    plugin.setApp(installedApp({ canInstall: false }))
    const update = useAppUpdate()
    await update.check()
    await update.download()
    await update.install()
    plugin.emitStopped('CANCELLED')
    await flushPromises()
    expect(update.failure.value).toBe('CANCELLED')
    expect(plugin.install).toHaveBeenCalledTimes(1)

    await update.install()
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    plugin.setApp(installedApp({ canInstall: true, readySha256: 'a'.repeat(64) }))
    plugin.emitStopped('CANCELLED')
    await flushPromises()
    expect(plugin.install).toHaveBeenCalledTimes(2)

    visibility.mockRestore()
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(plugin.install).toHaveBeenCalledTimes(3)
    expect(update.failure.value).toBeNull()

    plugin.emitStopped('CANCELLED')
    await flushPromises()
    expect(plugin.install).toHaveBeenCalledTimes(3)
    expect(update.failure.value).toBe('CANCELLED')
  })

  it('treats a reason it does not know as a plain failure', async () => {
    plugin.install.mockRejectedValueOnce(new Error('no code'))
    const update = useAppUpdate()
    await update.check()
    await update.download()
    await update.install()
    expect(update.failure.value).toBe('FAILED')
  })

  it('follows a download that a page reload left running', async () => {
    plugin.setApp(installedApp({ downloading: { sha256: 'a'.repeat(64), bytesDone: 250, bytesTotal: 1000 } }))
    plugin.download.mockImplementation(() => new Promise(() => {}))
    const update = useAppUpdate()
    await update.check()
    await flushPromises()
    expect(plugin.download).toHaveBeenCalledOnce()
    expect(update.phase.value).toBe('downloading')
    expect(update.bytesDone.value).toBe(250)
  })
})
