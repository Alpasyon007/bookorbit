import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn<(title: string, options?: object) => void>() }))
vi.mock('vue-sonner', () => ({ toast: { error: toastError } }))

import { noteAppRouteRefusal, resetAppRouteNoticeForTests } from '../app-route-notice'

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

afterEach(() => {
  resetAppRouteNoticeForTests()
  toastError.mockReset()
})

describe('noteAppRouteRefusal', () => {
  it('explains a refused app route once', async () => {
    noteAppRouteRefusal(answer(403, { errorCode: 'APP_ATTEST_REQUIRED' }))
    noteAppRouteRefusal(answer(403, { errorCode: 'APP_ATTEST_REQUIRED' }))
    await flushPromises()

    expect(toastError).toHaveBeenCalledTimes(1)
  })

  it('ignores other refusals and statuses', async () => {
    noteAppRouteRefusal(answer(403, { errorCode: 'FORBIDDEN' }))
    noteAppRouteRefusal(answer(500, { errorCode: 'APP_ATTEST_REQUIRED' }))
    await flushPromises()

    expect(toastError).not.toHaveBeenCalled()
  })

  it('leaves the response readable for its caller', async () => {
    const response = answer(403, { errorCode: 'APP_ATTEST_REQUIRED' })
    noteAppRouteRefusal(response)

    await expect(response.json()).resolves.toEqual({ errorCode: 'APP_ATTEST_REQUIRED' })
  })
})
