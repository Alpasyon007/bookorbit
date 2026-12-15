// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()
vi.mock('@/lib/api', () => ({ api: (...args: [string, RequestInit?]) => api(...args) }))

import { loadResearchOptions, resetResearchOptions, useRequestResearch } from '../composables/useRequestResearch'

function respond(body: unknown) {
  return Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response)
}

function optionsWith(autoGrabMinScore: number) {
  return { autoGrabMinScore, lowestMinScore: 50, profileActive: { ebook: true, audiobook: false } }
}

beforeEach(() => {
  api.mockReset()
  resetResearchOptions()
})

describe('useRequestResearch', () => {
  it('reads the options once and answers from memory after that', async () => {
    api.mockImplementation(() => respond(optionsWith(80)))
    const { options, loadOptions } = useRequestResearch()
    expect(options.value).toBeNull()

    expect(await loadOptions()).toEqual(optionsWith(80))
    expect(await loadOptions()).toEqual(optionsWith(80))

    expect(options.value).toEqual(optionsWith(80))
    expect(api.mock.calls).toEqual([['/api/v1/book-request-research/options']])
  })

  it('asks again when told to, and takes up what changed', async () => {
    api.mockImplementation(() => respond(optionsWith(80)))
    await loadResearchOptions()

    api.mockImplementation(() => respond(optionsWith(65)))
    expect((await loadResearchOptions(true))?.autoGrabMinScore).toBe(65)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('shares one request between callers that ask at the same moment', async () => {
    api.mockImplementation(() => respond(optionsWith(80)))

    const answers = await Promise.all([loadResearchOptions(), loadResearchOptions(true), loadResearchOptions()])

    expect(answers.map((answer) => answer?.autoGrabMinScore)).toEqual([80, 80, 80])
    expect(api).toHaveBeenCalledOnce()
  })

  it('stays unknown after an answer it cannot use, and tries again the next time', async () => {
    const { options } = useRequestResearch()
    for (const answer of [
      () => respond({ id: 7, status: 'approved' }),
      () => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve(optionsWith(80)) } as Response),
      () => Promise.reject(new Error('offline')),
      () => Promise.resolve({ ok: true, json: () => Promise.reject(new SyntaxError('not json')) } as Response),
    ]) {
      api.mockImplementation(answer)
      expect(await loadResearchOptions()).toBeNull()
      expect(options.value).toBeNull()
    }

    api.mockImplementation(() => respond(optionsWith(80)))
    expect((await loadResearchOptions())?.autoGrabMinScore).toBe(80)
    expect(api).toHaveBeenCalledTimes(5)
  })

  it('keeps the last good answer when a later read fails', async () => {
    api.mockImplementation(() => respond(optionsWith(80)))
    await loadResearchOptions()

    api.mockImplementation(() => Promise.reject(new Error('offline')))
    expect((await loadResearchOptions(true))?.autoGrabMinScore).toBe(80)

    api.mockImplementation(() => respond({ unrelated: true }))
    expect((await loadResearchOptions(true))?.autoGrabMinScore).toBe(80)
  })

  it('is not refilled by an answer that was on its way when it was reset', async () => {
    let answer!: (response: Response) => void
    api.mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)))
    const pending = loadResearchOptions()

    resetResearchOptions()
    answer(await respond(optionsWith(80)))

    expect(await pending).toBeNull()
    expect(useRequestResearch().options.value).toBeNull()
  })
})
