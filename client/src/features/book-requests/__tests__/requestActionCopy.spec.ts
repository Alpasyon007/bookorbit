// @vitest-environment node
import { describe, expect, it } from 'vitest'
import en from '@/locales/en.json'
import { REQUEST_ACTIONS } from '../requestSelection'

/**
 * BookOrbit++: the row menu, the bulk bar and the partial result line read their copy through keys
 * built from the action name, which the locale validator cannot follow. An action added without its
 * strings would otherwise show a raw key in exactly one place and pass every other check.
 */
const copy = en.bookRequests as unknown as {
  rowMenu: Record<string, Record<string, string> | string>
  bulkBar: { action: Record<string, string>; why: Record<string, string> }
  bulkResult: { partial: Record<string, string> }
}

describe('request action copy', () => {
  it.each(REQUEST_ACTIONS)('names %s for a single row and for each half of a pair', (action) => {
    const variants = copy.rowMenu[action]
    expect(Object.keys(variants as object).sort()).toEqual(['audiobook', 'both', 'ebook', 'one'])
    for (const text of Object.values(variants as object)) expect(text).toEqual(expect.stringMatching(/\S/))
  })

  it.each(REQUEST_ACTIONS)('labels %s in the bulk bar, and says why it reaches nothing', (action) => {
    expect(copy.bulkBar.action[action]).toEqual(expect.stringMatching(/\S/))
    expect(copy.bulkBar.why[action]).toEqual(expect.stringMatching(/\S/))
  })

  // Picking releases is a run through the picker, not a batch call, so it never reports a partial result.
  it.each(REQUEST_ACTIONS.filter((action) => action !== 'pick'))('reports a partly failed %s batch with the same counts as the others', (action) => {
    const text = copy.bulkResult.partial[action]
    expect(text).toContain('{done} of {total}')
    expect(text).toContain('{failed, plural, one {The # left is still selected.} other {The # left are still selected.}}')
  })
})
