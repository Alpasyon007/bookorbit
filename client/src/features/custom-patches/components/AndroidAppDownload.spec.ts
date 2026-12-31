import type { AppPackageRelease } from '@bookorbit/types'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { packageRelease } from '@/features/native/update/__tests__/fixtures'
import AndroidAppDownload from './AndroidAppDownload.vue'

const fetchAppRelease = vi.hoisted(() => vi.fn<() => Promise<AppPackageRelease | null>>())
const downloadFromUrl = vi.hoisted(() => vi.fn<(url: string, fileName: string) => Promise<void>>())
vi.mock('@/features/native/update/update-api', () => ({ fetchAppRelease }))
vi.mock('@/lib/download', () => ({ downloadFromUrl }))

async function mountSection() {
  const wrapper = mount(AndroidAppDownload)
  await flushPromises()
  return wrapper
}

describe('AndroidAppDownload', () => {
  beforeEach(() => {
    fetchAppRelease.mockReset().mockResolvedValue(packageRelease())
    downloadFromUrl.mockReset().mockResolvedValue(undefined)
  })

  it('renews the session before it opens the package link', async () => {
    const wrapper = await mountSection()
    expect(wrapper.text()).toContain('3.14.0-custom.2')

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(fetchAppRelease).toHaveBeenCalledTimes(2)
    expect(downloadFromUrl).toHaveBeenCalledWith('/api/v1/bookorbitpp/app-update/package', 'BookOrbitPP-3.14.0-custom.2.apk')
    expect(fetchAppRelease.mock.invocationCallOrder[1]).toBeLessThan(downloadFromUrl.mock.invocationCallOrder[0]!)
  })

  it('offers no button when the server carries no app', async () => {
    fetchAppRelease.mockResolvedValue(null)
    const wrapper = await mountSection()

    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.text()).toContain('does not include the Android app')
  })

  it('does not open the link when the server stopped offering the app', async () => {
    const wrapper = await mountSection()
    fetchAppRelease.mockResolvedValue(null)

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(downloadFromUrl).not.toHaveBeenCalled()
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('retries a failed check', async () => {
    fetchAppRelease.mockRejectedValueOnce(new Error('offline'))
    const wrapper = await mountSection()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('3.14.0-custom.2')
  })
})
