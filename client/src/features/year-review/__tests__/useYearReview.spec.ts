import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'

const apiMock = vi.hoisted(() => vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))

import { useYearReview } from '../composables/useYearReview'
import { makeReview } from './fixtures'

function respond(status: number, body: unknown = {}): Response {
  return { ok: status < 400, status, json: async () => body } as Response
}

describe('useYearReview', () => {
  beforeEach(() => {
    apiMock.mockReset()
  })

  it('loads the requested year', async () => {
    apiMock.mockResolvedValue(respond(200, makeReview()))
    const scope = effectScope()
    const state = scope.run(() => useYearReview(2026))!
    await flushPromises()
    expect(apiMock.mock.calls[0]![0]).toBe('/api/v1/bookorbitpp/year-review/2026')
    expect(state.status.value).toBe('ready')
    expect(state.review.value?.year).toBe(2026)
    scope.stop()
  })

  it.each([
    [403, 'unavailable'],
    [400, 'invalid-year'],
    [500, 'error'],
  ])('maps a %i answer to %s', async (status, expected) => {
    apiMock.mockResolvedValue(respond(status))
    const scope = effectScope()
    const state = scope.run(() => useYearReview(2026))!
    await flushPromises()
    expect(state.status.value).toBe(expected)
    expect(state.review.value).toBeNull()
    scope.stop()
  })

  it('reloads when the year changes', async () => {
    apiMock.mockResolvedValue(respond(200, makeReview()))
    const year = ref(2026)
    const scope = effectScope()
    scope.run(() => useYearReview(year))
    await flushPromises()
    year.value = 2025
    await nextTick()
    await flushPromises()
    expect(apiMock.mock.calls.map(([url]) => url)).toEqual(['/api/v1/bookorbitpp/year-review/2026', '/api/v1/bookorbitpp/year-review/2025'])
    scope.stop()
  })
})
