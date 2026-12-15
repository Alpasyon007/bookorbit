/** BookOrbit++: the rules behind "Search again" and the low score warning, kept out of the components so they can be tested. */
import { BOOK_REQUEST_MEDIA_KINDS, isBookRequestMediaKind, MIN_REQUEST_RESEARCH_SCORE } from '@bookorbit/types'
import type { RequestResearchOptions, RequestResearchPayload } from '@bookorbit/types'

const FLOOR_STEP = 5

/**
 * The floors the form offers: the usual one first, then every multiple of five below it, ending at
 * the lowest the server takes. A usual floor already at the bottom leaves that one choice.
 */
export function researchFloorChoices(usual: number, lowest: number): number[] {
  if (!Number.isFinite(usual)) return []
  const choices = [usual]
  if (!Number.isFinite(lowest) || lowest >= usual) return choices
  for (let floor = Math.ceil(usual / FLOOR_STEP) * FLOOR_STEP - FLOOR_STEP; floor > lowest; floor -= FLOOR_STEP) choices.push(floor)
  choices.push(lowest)
  return choices
}

/** Unknown floor means no claim: a release is only called low against a floor the server stated. */
export function isBelowAutoFloor(score: number, floor: number | null | undefined): boolean {
  return typeof floor === 'number' && Number.isFinite(floor) && score < floor
}

/**
 * Only a body that states the usual floor as a number becomes options. Anything else reads as "not
 * known", which shows no score choice and asks for no confirmation, rather than inventing a floor.
 */
export function parseResearchOptions(body: unknown): RequestResearchOptions | null {
  const value = body as Partial<RequestResearchOptions> | null | undefined
  if (typeof value?.autoGrabMinScore !== 'number' || !Number.isFinite(value.autoGrabMinScore)) return null
  const lowest = typeof value.lowestMinScore === 'number' && Number.isFinite(value.lowestMinScore) ? value.lowestMinScore : MIN_REQUEST_RESEARCH_SCORE
  return {
    autoGrabMinScore: value.autoGrabMinScore,
    lowestMinScore: lowest,
    profileActive: {
      ebook: value.profileActive?.ebook === true,
      audiobook: value.profileActive?.audiobook === true,
    },
  }
}

/**
 * Ignoring the profile is only worth offering where one of the media being searched has a profile.
 * With no media named, any medium counts. A stored medium that is no longer offered has none.
 */
export function researchOffersProfileBypass(options: RequestResearchOptions | null, mediaKinds?: readonly string[]): boolean {
  if (!options) return false
  const kinds = mediaKinds?.length ? mediaKinds : BOOK_REQUEST_MEDIA_KINDS
  return kinds.some((kind) => isBookRequestMediaKind(kind) && options.profileActive[kind])
}

/**
 * What is sent: a floor only when it is one of the lower choices, since leaving it out means the
 * instance floor as it stands when the search runs, and the profile flag only when it was ticked.
 */
export function researchPayload(options: RequestResearchOptions | null, minScore: number | null, ignoreProfile: boolean): RequestResearchPayload {
  const payload: RequestResearchPayload = {}
  if (options && minScore !== null && minScore < options.autoGrabMinScore) payload.minScore = minScore
  if (ignoreProfile) payload.ignoreProfile = true
  return payload
}
