import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import en from '@/locales/en.json'
import AppUpdatePage from '../AppUpdatePage.vue'
import { APP_UPDATE_FAILURES } from '../update-plugin'
import { resetAppUpdateForTests } from '../useAppUpdate'
import { fakeAppUpdatePlugin, installedApp, jsonResponse, packageRelease } from './fixtures'

const mocks = vi.hoisted(() => ({ plugin: undefined as unknown, api: vi.fn<(path: string) => Promise<Response>>() }))

vi.mock('@/lib/api', () => ({ api: mocks.api }))
vi.mock('../../net/server-origin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../net/server-origin')>()),
  isBundledApp: () => true,
}))
vi.mock('../../platform', () => ({ isNativeApp: () => true, nativePlugin: () => mocks.plugin }))

const copy = en.bookorbitpp.appUpdate

describe('AppUpdatePage', () => {
  let plugin: ReturnType<typeof fakeAppUpdatePlugin>
  let wrapper: VueWrapper

  beforeEach(() => {
    resetAppUpdateForTests()
    plugin = fakeAppUpdatePlugin()
    mocks.plugin = plugin
    mocks.api.mockReset().mockImplementation(async () => jsonResponse({ release: packageRelease() }))
  })

  afterEach(() => wrapper?.unmount())

  async function open() {
    wrapper = mount(AppUpdatePage, { global: { stubs: { PageTitleRow: true } } })
    await flushPromises()
  }

  const part = (name: string) => wrapper.find(`[data-testid="app-update-${name}"]`)

  async function press(name: string) {
    await part(name).trigger('click')
    await flushPromises()
  }

  it('shows both versions and starts only when Update is pressed', async () => {
    await open()
    expect(part('installed').text()).toBe('3.14.0-custom.1')
    expect(part('offered').text()).toBe('3.14.0-custom.2')
    expect(part('status').text()).toBe(copy.status.available)
    expect(plugin.download).not.toHaveBeenCalled()

    await press('start')
    expect(plugin.download).toHaveBeenCalledWith(packageRelease())
    expect(plugin.install).toHaveBeenCalledWith(packageRelease())
    expect(part('install').exists()).toBe(true)
  })

  it('leaves the install for later when the user went elsewhere during the download', async () => {
    let finish = () => {}
    plugin.download.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
    await open()
    await press('start')
    wrapper.unmount()
    finish()
    await flushPromises()
    expect(plugin.install).not.toHaveBeenCalled()
  })

  it('shows progress and can be cancelled', async () => {
    let stop = (_reason: unknown) => {}
    plugin.download.mockImplementation(() => new Promise((_resolve, reject) => (stop = reject)))
    await open()
    await press('start')
    plugin.emitProgress({ sha256: 'a'.repeat(64), bytesDone: 500, bytesTotal: 1000 })
    await flushPromises()
    expect(part('progress').find('[role="progressbar"]').attributes('aria-valuenow')).toBe('50')

    await press('cancel')
    expect(plugin.cancel).toHaveBeenCalledOnce()
    stop({ code: 'CANCELLED' })
    await flushPromises()
    expect(part('failure').text()).toBe(copy.failures.CANCELLED)
    expect(plugin.install).not.toHaveBeenCalled()
    expect(part('start').exists()).toBe(true)
  })

  it('explains a failed download and a failed check', async () => {
    plugin.download.mockRejectedValue({ code: 'CORRUPT' })
    await open()
    await press('start')
    expect(part('failure').text()).toBe(copy.failures.CORRUPT)

    wrapper.unmount()
    resetAppUpdateForTests()
    mocks.api.mockRejectedValue(new Error('offline'))
    await open()
    expect(part('failure').text()).toBe(copy.checkFailed)
    expect(part('check').exists()).toBe(true)
  })

  it('offers no update from an older server or a package with another key', async () => {
    mocks.api.mockResolvedValue(jsonResponse({ release: packageRelease({ versionCode: 3130002 }) }))
    await open()
    expect(part('status').text()).toBe(copy.status.appNewer)
    expect(part('start').exists()).toBe(false)

    mocks.api.mockResolvedValue(jsonResponse({ release: packageRelease({ signerSha256: 'f'.repeat(64) }) }))
    await press('check')
    expect(part('status').text()).toBe(copy.status.otherKey)
    expect(part('start').exists()).toBe(false)
  })

  it('mentions the install permission only until it is given', async () => {
    plugin.setApp(installedApp({ canInstall: false }))
    await open()
    expect(part('permission').exists()).toBe(true)
    plugin.setApp(installedApp())
    wrapper.unmount()
    await open()
    expect(part('permission').exists()).toBe(false)
  })

  it('has wording for every reason the app can give', () => {
    expect(Object.keys(copy.failures).sort()).toEqual([...APP_UPDATE_FAILURES].sort())
  })
})
