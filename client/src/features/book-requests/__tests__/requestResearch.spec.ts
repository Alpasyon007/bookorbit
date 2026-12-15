// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { RequestResearchOptions } from '@bookorbit/types'
import { isBelowAutoFloor, parseResearchOptions, researchFloorChoices, researchOffersProfileBypass, researchPayload } from '../requestResearch'

function options(overrides: Partial<RequestResearchOptions> = {}): RequestResearchOptions {
  return { autoGrabMinScore: 80, lowestMinScore: 50, profileActive: { ebook: false, audiobook: false }, ...overrides }
}

describe('researchFloorChoices', () => {
  it('starts at the usual floor and steps down by five to the lowest', () => {
    expect(researchFloorChoices(80, 50)).toEqual([80, 75, 70, 65, 60, 55, 50])
  })

  it('keeps a usual floor that is not a multiple of five, then falls onto the multiples below it', () => {
    expect(researchFloorChoices(83, 50)).toEqual([83, 80, 75, 70, 65, 60, 55, 50])
    expect(researchFloorChoices(52, 50)).toEqual([52, 50])
  })

  it('ends at the lowest floor even when that is not a multiple of five', () => {
    expect(researchFloorChoices(70, 52)).toEqual([70, 65, 60, 55, 52])
  })

  it('offers the usual floor alone when there is nothing below it', () => {
    expect(researchFloorChoices(50, 50)).toEqual([50])
    expect(researchFloorChoices(50, 60)).toEqual([50])
  })

  it('never repeats a floor', () => {
    for (let usual = 50; usual <= 100; usual++) {
      const choices = researchFloorChoices(usual, 50)
      expect(new Set(choices).size).toBe(choices.length)
      expect(choices[0]).toBe(usual)
      expect(choices.at(-1)).toBe(50)
      expect([...choices].sort((a, b) => b - a)).toEqual(choices)
    }
  })

  it('offers nothing against a floor that is not a number', () => {
    expect(researchFloorChoices(Number.NaN, 50)).toEqual([])
    expect(researchFloorChoices(80, Number.NaN)).toEqual([80])
  })
})

describe('isBelowAutoFloor', () => {
  it('is true only under a floor that is known', () => {
    expect(isBelowAutoFloor(79, 80)).toBe(true)
    expect(isBelowAutoFloor(80, 80)).toBe(false)
    expect(isBelowAutoFloor(95, 80)).toBe(false)
  })

  it('claims nothing while the floor is unknown', () => {
    expect(isBelowAutoFloor(10, null)).toBe(false)
    expect(isBelowAutoFloor(10, undefined)).toBe(false)
    expect(isBelowAutoFloor(10, Number.NaN)).toBe(false)
    expect(isBelowAutoFloor(10, Number.POSITIVE_INFINITY)).toBe(false)
  })
})

describe('parseResearchOptions', () => {
  it('reads a well formed answer', () => {
    const body = { autoGrabMinScore: 75, lowestMinScore: 50, profileActive: { ebook: true, audiobook: false } }
    expect(parseResearchOptions(body)).toEqual(body)
  })

  it('treats anything that states no usual floor as not known', () => {
    const bodies: unknown[] = [
      null,
      undefined,
      'nope',
      [],
      {},
      { id: 7, status: 'approved' },
      { autoGrabMinScore: '80' },
      { autoGrabMinScore: Number.NaN },
    ]
    for (const body of bodies) expect(parseResearchOptions(body)).toBeNull()
  })

  it('fills in what a partial answer leaves out without inventing a profile', () => {
    expect(parseResearchOptions({ autoGrabMinScore: 70 })).toEqual({
      autoGrabMinScore: 70,
      lowestMinScore: 50,
      profileActive: { ebook: false, audiobook: false },
    })
    expect(parseResearchOptions({ autoGrabMinScore: 70, profileActive: { ebook: 'yes', audiobook: true } })?.profileActive).toEqual({
      ebook: false,
      audiobook: true,
    })
  })
})

describe('researchOffersProfileBypass', () => {
  const audioOnly = options({ profileActive: { ebook: false, audiobook: true } })

  it('offers it only for a medium that has a profile', () => {
    expect(researchOffersProfileBypass(audioOnly, ['audiobook'])).toBe(true)
    expect(researchOffersProfileBypass(audioOnly, ['ebook'])).toBe(false)
    expect(researchOffersProfileBypass(audioOnly, ['ebook', 'audiobook'])).toBe(true)
  })

  it('counts any medium when none is named', () => {
    expect(researchOffersProfileBypass(audioOnly)).toBe(true)
    expect(researchOffersProfileBypass(audioOnly, [])).toBe(true)
    expect(researchOffersProfileBypass(options())).toBe(false)
  })

  it('offers nothing for a medium that is no longer offered, or before the options are known', () => {
    expect(researchOffersProfileBypass(audioOnly, ['comic'])).toBe(false)
    expect(researchOffersProfileBypass(null, ['audiobook'])).toBe(false)
  })
})

describe('researchPayload', () => {
  it('sends nothing for the usual floor with the profile left on', () => {
    expect(researchPayload(options(), null, false)).toEqual({})
    expect(researchPayload(options(), 80, false)).toEqual({})
  })

  it('names a floor only when it is lower than the usual one', () => {
    expect(researchPayload(options(), 60, false)).toEqual({ minScore: 60 })
    expect(researchPayload(options(), 90, false)).toEqual({})
  })

  it('carries the profile flag only when it was ticked', () => {
    expect(researchPayload(options(), null, true)).toEqual({ ignoreProfile: true })
    expect(researchPayload(options(), 55, true)).toEqual({ minScore: 55, ignoreProfile: true })
  })

  it('names no floor while the options are unknown', () => {
    expect(researchPayload(null, 60, false)).toEqual({})
  })
})
