import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'

const apiMock = vi.hoisted(() => vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))

const filters = vi.hoisted(() => ({ value: { libraryIds: [] as number[] } }))
vi.mock('./useStatisticsConfig', () => ({ useStatisticsConfig: () => ({ filters }) }))

import { fetchActivityGenreTime } from '../api/activity.api'
import { useActivityCalendar, useActivityDay, useActivityPace, useActivityQuery } from './useActivityStatistics'

function respond(status: number, body: unknown = {}): Response {
  return { ok: status < 400, status, json: async () => body } as Response
}

function urls(): string[] {
  return apiMock.mock.calls.map(([url]) => String(url))
}

describe('activity statistics composables', () => {
  beforeEach(() => {
    apiMock.mockReset()
    filters.value = { libraryIds: [] }
  })

  it('asks for the calendar year with the library filter', async () => {
    filters.value = { libraryIds: [3, 5] }
    apiMock.mockResolvedValue(respond(200, { year: 2026, availableYears: [2026], days: [] }))
    const scope = effectScope()
    const state = scope.run(() => useActivityCalendar(2026))!
    await flushPromises()
    expect(urls()).toEqual(['/api/v1/user-statistics/activity-calendar/2026?libraryIds=3&libraryIds=5'])
    expect(state.status.value).toBe('ready')
    scope.stop()
  })

  it('stays idle without a day and loads one when given', async () => {
    apiMock.mockResolvedValue(respond(200, { day: '2026-04-02', timezone: 'UTC', totals: {}, sessions: [] }))
    const day = ref<string | null>(null)
    const scope = effectScope()
    const state = scope.run(() => useActivityDay(day))!
    await flushPromises()
    expect(state.status.value).toBe('idle')
    expect(apiMock).not.toHaveBeenCalled()
    day.value = '2026-04-02'
    await nextTick()
    await flushPromises()
    expect(urls()).toEqual(['/api/v1/user-statistics/activity-days/2026-04-02'])
    expect(state.status.value).toBe('ready')
    scope.stop()
  })

  it('sends the pace filters it was given', async () => {
    apiMock.mockResolvedValue(respond(200, { bands: [] }))
    const scope = effectScope()
    scope.run(() => useActivityPace('epub', 'reading'))
    await flushPromises()
    expect(urls()).toEqual(['/api/v1/user-statistics/activity-details/pace?format=epub&media=reading'])
    scope.stop()
  })

  it('treats a refused route as unavailable and other failures as errors', async () => {
    const scope = effectScope()
    apiMock.mockResolvedValueOnce(respond(403))
    const refused = scope.run(() =>
      useActivityQuery(
        () => ({}),
        () => fetchActivityGenreTime({ libraryIds: [] }),
      ),
    )!
    await flushPromises()
    expect(refused.status.value).toBe('unavailable')

    apiMock.mockResolvedValueOnce(respond(500))
    const failed = scope.run(() =>
      useActivityQuery(
        () => ({}),
        () => fetchActivityGenreTime({ libraryIds: [] }),
      ),
    )!
    await flushPromises()
    expect(failed.status.value).toBe('error')
    scope.stop()
  })

  it('keeps the newest answer when inputs change quickly', async () => {
    const resolvers: Array<(value: string) => void> = []
    const input = ref(1)
    const scope = effectScope()
    const state = scope.run(() =>
      useActivityQuery(
        () => input.value,
        (value, signal) =>
          new Promise<string>((resolve, reject) => {
            resolvers[value] = resolve
            signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
          }),
      ),
    )!
    input.value = 2
    await nextTick()
    resolvers[2]!('second')
    await flushPromises()
    resolvers[1]?.('first')
    await flushPromises()
    expect(state.data.value).toBe('second')
    scope.stop()
  })
})
