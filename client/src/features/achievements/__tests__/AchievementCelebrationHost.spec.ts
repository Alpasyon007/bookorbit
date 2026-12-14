import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import type { NotificationItem } from '@bookorbit/types'
import { i18n } from '@/i18n'
import { bookorbitpp } from '@/locales/en.json'
const messages = { bookorbitpp }
import { makeAchievement } from './fixtures'

const apiMock = vi.hoisted(() => vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))

const pushMock = vi.hoisted(() => vi.fn<(to: unknown) => Promise<void>>())
vi.mock('vue-router', () => ({ useRouter: () => ({ push: pushMock }) }))

const user = vi.hoisted(() => ({ value: { id: 1, settings: {} as Record<string, unknown> } }))
vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user }) }))

const notifications = ref<NotificationItem[]>([])
vi.mock('@/features/notifications/composables/useNotifications', () => ({ useNotifications: () => ({ notifications }) }))

import AchievementCelebrationHost from '../components/AchievementCelebrationHost.vue'

function respond(status: number, body?: unknown): Response {
  return { ok: status < 400, status, text: async () => (body === undefined ? '' : JSON.stringify(body)) } as Response
}

const CLAIM = {
  claimId: '6d8f9a0e-1c2b-4f3a-9e8d-7c6b5a4f3e2d',
  expiresAt: '2026-12-14T12:15:00.000Z',
  achievement: makeAchievement({ key: 'night_owl', name: 'Night Owl', description: 'Read after midnight', rarity: 'rare', earned: true }),
}

describe('AchievementCelebrationHost', () => {
  beforeAll(() => {
    i18n.global.mergeLocaleMessage('en', messages)
  })

  beforeEach(() => {
    apiMock.mockReset()
    pushMock.mockReset()
    notifications.value = []
    user.value = { id: 1, settings: {} }
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('celebrates a claimed achievement and acknowledges it when dismissed', async () => {
    apiMock.mockResolvedValueOnce(respond(200, CLAIM)).mockResolvedValue(respond(204))
    const wrapper = mount(AchievementCelebrationHost, { attachTo: document.body })
    await flushPromises()
    expect(document.body.textContent).toContain('Night Owl')
    expect(document.body.textContent).toContain('Achievement unlocked')

    const dismiss = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.includes('Nice!'))
    dismiss!.click()
    await flushPromises()
    expect(apiMock.mock.calls[1]![0]).toBe(`/api/v1/achievements/celebrations/${CLAIM.claimId}/acknowledge`)
    expect(document.body.textContent).not.toContain('Night Owl')
    wrapper.unmount()
  })

  it('acknowledges and opens the achievements page from the view button', async () => {
    apiMock.mockResolvedValueOnce(respond(200, CLAIM)).mockResolvedValue(respond(204))
    const wrapper = mount(AchievementCelebrationHost, { attachTo: document.body })
    await flushPromises()
    const view = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.includes('View achievements'))
    view!.click()
    await flushPromises()
    expect(pushMock).toHaveBeenCalledWith({ name: 'achievements' })
    wrapper.unmount()
  })

  it('stays quiet when the reader turned achievements off', async () => {
    user.value = { id: 1, settings: { achievementPreferences: { enabled: false } } }
    const wrapper = mount(AchievementCelebrationHost, { attachTo: document.body })
    await flushPromises()
    expect(apiMock).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('checks again shortly after an unlock notification arrives', async () => {
    vi.useFakeTimers()
    apiMock.mockResolvedValue(respond(204))
    const wrapper = mount(AchievementCelebrationHost, { attachTo: document.body })
    await flushPromises()
    expect(apiMock).toHaveBeenCalledTimes(1)
    notifications.value = [
      {
        id: 9,
        type: 'achievement_unlocked',
        title: 'Achievement unlocked',
        message: null,
        actionUrl: null,
        meta: null,
        read: false,
        count: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as NotificationItem,
    ]
    await flushPromises()
    vi.advanceTimersByTime(2000)
    await flushPromises()
    expect(apiMock).toHaveBeenCalledTimes(2)
    wrapper.unmount()
    vi.useRealTimers()
  })
})
