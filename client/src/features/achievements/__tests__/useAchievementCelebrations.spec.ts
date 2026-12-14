import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { makeAchievement } from './fixtures'

const apiMock = vi.hoisted(() => vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))

import { CELEBRATION_CHECK_INTERVAL_MS, useAchievementCelebrations } from '../composables/useAchievementCelebrations'

function respond(status: number, body?: unknown): Response {
  return { ok: status < 400, status, text: async () => (body === undefined ? '' : JSON.stringify(body)) } as Response
}

function claim(id: string) {
  return { claimId: id, expiresAt: '2026-12-14T12:15:00.000Z', achievement: makeAchievement({ key: id, earned: true }) }
}

describe('useAchievementCelebrations', () => {
  beforeEach(() => {
    apiMock.mockReset()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('claims the next celebration and treats an empty answer as none', async () => {
    apiMock.mockResolvedValueOnce(respond(200, claim('a')))
    const state = useAchievementCelebrations(true)
    await state.check(true)
    expect(apiMock.mock.calls[0]).toEqual(['/api/v1/achievements/celebrations/claim', { method: 'POST' }])
    expect(state.current.value?.claimId).toBe('a')

    apiMock.mockResolvedValueOnce(respond(204))
    const empty = useAchievementCelebrations(true)
    await empty.check(true)
    expect(empty.current.value).toBeNull()
  })

  it('acknowledges the shown celebration and claims the one after it', async () => {
    apiMock
      .mockResolvedValueOnce(respond(200, claim('a')))
      .mockResolvedValueOnce(respond(204))
      .mockResolvedValueOnce(respond(200, claim('b')))
    const state = useAchievementCelebrations(true)
    await state.check(true)
    await state.acknowledge()
    expect(apiMock.mock.calls[1]![0]).toBe('/api/v1/achievements/celebrations/a/acknowledge')
    expect(state.current.value?.claimId).toBe('b')
  })

  it('does not ask while achievements are turned off', async () => {
    const enabled = ref(false)
    const state = useAchievementCelebrations(enabled)
    await state.check(true)
    expect(apiMock).not.toHaveBeenCalled()
  })

  it('spaces out ambient checks but not forced ones', async () => {
    apiMock.mockResolvedValue(respond(204))
    const state = useAchievementCelebrations(true)
    await state.check()
    await state.check()
    expect(apiMock).toHaveBeenCalledTimes(1)
    await state.check(true)
    expect(apiMock).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(CELEBRATION_CHECK_INTERVAL_MS + 1)
    await state.check()
    expect(apiMock).toHaveBeenCalledTimes(3)
  })

  it('stops asking a server that refuses the route', async () => {
    apiMock.mockResolvedValue(respond(403))
    const state = useAchievementCelebrations(true)
    await state.check(true)
    await state.check(true)
    await flushPromises()
    expect(apiMock).toHaveBeenCalledTimes(1)
  })
})
