// @vitest-environment node
import { effectScope, nextTick, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReleaseCandidateItem } from '@bookorbit/types'

const api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()
vi.mock('@/lib/api', () => ({ api: (...args: [string, RequestInit?]) => api(...args) }))

import { useLowScoreGrabConfirm } from '../composables/useLowScoreGrabConfirm'
import { resetResearchOptions } from '../composables/useRequestResearch'

const OPTIONS_URL = '/api/v1/book-request-research/options'

function respond(body: unknown) {
  return Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response)
}

function floorOf(autoGrabMinScore: number) {
  return respond({ autoGrabMinScore, lowestMinScore: 50, profileActive: { ebook: false, audiobook: false } })
}

function release(score: number, guid = 'g1'): ReleaseCandidateItem {
  return { indexerId: 1, guid, title: 'Spark of the Everflame', score, reasons: [] } as unknown as ReleaseCandidateItem
}

/** Lets the options answer, and everything chained on it, land. */
function settled() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

type Send = (release: ReleaseCandidateItem) => Promise<void>

async function use(send = vi.fn<Send>().mockResolvedValue(), scope = ref(7)) {
  const effects = effectScope()
  const confirm = effects.run(() => useLowScoreGrabConfirm(send, scope))!
  await settled()
  return { ...confirm, send, scope, stop: () => effects.stop() }
}

beforeEach(() => {
  api.mockReset()
  resetResearchOptions()
})

describe('useLowScoreGrabConfirm', () => {
  it('asks for the floor once when it is set up', async () => {
    api.mockImplementation(() => floorOf(80))
    const { floor } = await use()

    expect(api.mock.calls.map(([input]) => input)).toEqual([OPTIONS_URL])
    expect(floor.value).toBe(80)
  })

  it('parks a release that scores below the floor until it is confirmed', async () => {
    api.mockImplementation(() => floorOf(80))
    const { requestGrab, confirmGrab, pendingRelease, send } = await use()
    const low = release(79)

    requestGrab(low)
    expect(send).not.toHaveBeenCalled()
    expect(pendingRelease.value).toBe(low)

    confirmGrab()
    expect(send).toHaveBeenCalledExactlyOnceWith(low)
    expect(pendingRelease.value).toBeNull()

    // A second confirm has nothing left to send.
    confirmGrab()
    expect(send).toHaveBeenCalledOnce()
  })

  it('sends nothing when the person goes back', async () => {
    api.mockImplementation(() => floorOf(80))
    const { requestGrab, cancelGrab, confirmGrab, pendingRelease, send } = await use()

    requestGrab(release(40))
    cancelGrab()
    expect(pendingRelease.value).toBeNull()

    confirmGrab()
    expect(send).not.toHaveBeenCalled()
  })

  it.each([80, 81, 100])('sends a release scoring %i at once against a floor of 80', async (score) => {
    api.mockImplementation(() => floorOf(80))
    const { requestGrab, pendingRelease, send } = await use()
    const good = release(score)

    requestGrab(good)
    expect(send).toHaveBeenCalledExactlyOnceWith(good)
    expect(pendingRelease.value).toBeNull()
  })

  it('sends at once while the floor is unknown, whatever answered in its place', async () => {
    for (const answer of [
      () => respond({ id: 7, status: 'approved' }),
      () => Promise.resolve({ ok: false, status: 403, json: () => Promise.resolve({ message: 'no' }) } as Response),
      () => Promise.reject(new Error('offline')),
      () => Promise.resolve(undefined as unknown as Response),
      () => Promise.resolve({ ok: true } as Response),
    ]) {
      resetResearchOptions()
      api.mockImplementation(answer)
      const { requestGrab, pendingRelease, floor, send } = await use()

      requestGrab(release(1))
      expect(floor.value).toBeNull()
      expect(send).toHaveBeenCalledOnce()
      expect(pendingRelease.value).toBeNull()
    }
  })

  it('does not hold a click back for an answer that has not arrived yet', async () => {
    let answer!: (response: Response) => void
    api.mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)))
    const { requestGrab, send, floor } = await use()

    requestGrab(release(10))
    expect(send).toHaveBeenCalledOnce()

    answer(await floorOf(80))
    await settled()
    expect(floor.value).toBe(80)
    requestGrab(release(10, 'g2'))
    expect(send).toHaveBeenCalledOnce()
  })

  it('hands back what the send answered, so its failure still reaches the caller', async () => {
    api.mockImplementation(() => floorOf(80))
    const failure = new Error('grab rejected')
    const { requestGrab, confirmGrab } = await use(vi.fn<Send>().mockRejectedValue(failure))

    await expect(requestGrab(release(90))).rejects.toBe(failure)
    expect(requestGrab(release(10))).toBeUndefined()
    await expect(confirmGrab()).rejects.toBe(failure)
  })

  it('drops a parked release when the request under the picker changes', async () => {
    api.mockImplementation(() => floorOf(80))
    const { requestGrab, confirmGrab, pendingRelease, scope, send } = await use()

    requestGrab(release(10))
    scope.value = 8
    await nextTick()

    expect(pendingRelease.value).toBeNull()
    confirmGrab()
    expect(send).not.toHaveBeenCalled()
  })

  it('goes on warning from the last known floor when a later read of it fails', async () => {
    api.mockImplementation(() => floorOf(80))
    await use()

    api.mockImplementation(() => Promise.reject(new Error('offline')))
    const { requestGrab, pendingRelease, floor, send } = await use()

    expect(floor.value).toBe(80)
    requestGrab(release(60))
    expect(send).not.toHaveBeenCalled()
    expect(pendingRelease.value).not.toBeNull()
  })

  it('takes up a floor that was changed since the last picker', async () => {
    api.mockImplementation(() => floorOf(80))
    await use()

    api.mockImplementation(() => floorOf(60))
    const { requestGrab, floor, send } = await use()

    expect(floor.value).toBe(60)
    requestGrab(release(70))
    expect(send).toHaveBeenCalledOnce()
  })
})
