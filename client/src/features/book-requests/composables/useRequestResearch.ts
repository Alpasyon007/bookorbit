import { shallowRef } from 'vue'
import { api } from '@/lib/api'
import type { RequestResearchOptions } from '@bookorbit/types'
import { parseResearchOptions } from '../requestResearch'

const ENDPOINT = '/api/v1/book-request-research/options'

/**
 * BookOrbit++: the instance's score floor and whether a release profile is set, for the search-again
 * form and for the warning on a hand-picked release that scores below the floor.
 *
 * One answer for the whole app, because the picker asks on every open and the answer only moves
 * when an admin changes the request settings. Null means nobody knows yet: a failed or malformed
 * answer never replaces a good one, and never invents a floor where there was none.
 */
const options = shallowRef<RequestResearchOptions | null>(null)
let loaded = false
let inFlight: Promise<RequestResearchOptions | null> | null = null
/** Bumped by a reset, so an answer already on its way cannot refill a cache that was just emptied. */
let generation = 0

async function fetchOptions(): Promise<RequestResearchOptions | null> {
  const current = generation
  try {
    const res = await api(ENDPOINT)
    if (!res.ok) return options.value
    const parsed = parseResearchOptions(await res.json())
    if (parsed && current === generation) {
      options.value = parsed
      loaded = true
    }
  } catch {
    // Both callers work without an answer: the form searches at the usual floor, the picker sends at once.
  }
  return options.value
}

/** The cached answer once there is one. `force` asks again, which the form does every time it opens. */
export function loadResearchOptions(force = false): Promise<RequestResearchOptions | null> {
  if (loaded && !force) return Promise.resolve(options.value)
  if (!inFlight) {
    const request = fetchOptions().finally(() => {
      if (inFlight === request) inFlight = null
    })
    inFlight = request
  }
  return inFlight
}

/** Forgets the answer. For specs, where one case's floor must not leak into the next. */
export function resetResearchOptions(): void {
  generation++
  options.value = null
  loaded = false
  inFlight = null
}

export function useRequestResearch() {
  return { options, loadOptions: loadResearchOptions }
}
