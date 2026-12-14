import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { i18n } from '@/i18n'
import { bookorbitpp } from '@/locales/en.json'
const messages = { bookorbitpp }

const apiMock = vi.hoisted(() => vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))

const demo = vi.hoisted(() => ({ restricted: false }))
vi.mock('@/features/auth/composables/usePermissions', async () => {
  const { computed } = await import('vue')
  return { usePermissions: () => ({ isDemoRestrictedAccount: computed(() => demo.restricted) }) }
})
vi.mock('@/features/auth/composables/useAuth', async () => {
  const { ref } = await import('vue')
  return { useAuth: () => ({ user: ref({ id: 1, settings: { timezone: 'UTC' } }) }) }
})

import AchievementResetButton from '../components/AchievementResetButton.vue'

describe('AchievementResetButton', () => {
  beforeAll(() => {
    i18n.global.mergeLocaleMessage('en', messages)
  })

  beforeEach(() => {
    apiMock.mockReset()
    demo.restricted = false
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('asks for confirmation before resetting and reports the reset', async () => {
    apiMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ categories: [], totalEarned: 0, totalAvailable: 0, countingFrom: '2026-12-15' }),
    } as Response)
    const wrapper = mount(AchievementResetButton, { attachTo: document.body })
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(apiMock).not.toHaveBeenCalled()

    const confirm = [...document.body.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === i18n.global.t('settings.account.achievementReset.confirm'),
    )
    confirm!.click()
    await flushPromises()
    expect(apiMock.mock.calls[0]![0]).toBe('/api/v1/achievements/reset')
    expect(apiMock.mock.calls[0]![1]).toMatchObject({ method: 'POST', body: '{}' })
    expect(wrapper.emitted('reset')).toHaveLength(1)
    wrapper.unmount()
  })

  it('is hidden from demo accounts the server would refuse', () => {
    demo.restricted = true
    const wrapper = mount(AchievementResetButton)
    expect(wrapper.find('button').exists()).toBe(false)
    wrapper.unmount()
  })
})
