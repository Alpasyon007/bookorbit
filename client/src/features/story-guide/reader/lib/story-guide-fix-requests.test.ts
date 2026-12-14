import { describe, expect, it } from 'vitest'
import { STORY_GUIDE_FIX_DATA_MAX_BYTES } from '@bookorbit/types'

import {
  addLineFix,
  addTieFix,
  fixFrom,
  hideEntryFix,
  hideLineFix,
  hideTieFix,
  mergeFix,
  renameFix,
  replaceLineFix,
  retypeTieFix,
  splitFix,
  tabFix,
} from './story-guide-fix-requests'
import { describeFix, fixesOfEntry } from './story-guide-fix-labels'
import { storyGuideFixture } from './story-guide-fixture.test-helper'
import { revealStoryGuide, type RevealedEntry } from './story-guide-reveal'
import { jsonByteLength } from './story-guide-targets'

const position = { section: 3, offset: 120, atEnd: false }
const guide = revealStoryGuide(storyGuideFixture(), position)
const holmes = guide.entryByKey.get('holmes')!
const watson = guide.entryByKey.get('watson')!

describe('fix requests', () => {
  it('shows an added fix from the reader’s place, or as early as it can', () => {
    expect(fixFrom(position, 'here')).toEqual({ s: 3, o: 120 })
    expect(fixFrom({ section: 3, offset: null, atEnd: false }, 'here')).toEqual({ s: 3, o: 0 })
    expect(fixFrom(position, 'start')).toBeNull()
    expect(fixFrom(null, 'here')).toBeNull()
  })

  it('targets an entry by key and names', () => {
    expect(renameFix(holmes, '  Mr Holmes ', { s: 3, o: 120 })).toMatchObject({
      kind: 'rename',
      target: { key: 'holmes', names: ['sherlock-holmes', 'holmes'] },
      data: { name: 'Mr Holmes' },
      from: { s: 3, o: 120 },
    })
    expect(tabFix(holmes, 'term')).toMatchObject({ kind: 'kind', data: { kind: 'term' }, from: null })
    expect(hideEntryFix(watson)).toMatchObject({ kind: 'hide', data: {} })
    expect(splitFix(holmes, 'Holmes')).toMatchObject({ kind: 'split', data: { name: 'Holmes' } })
    expect(typeof renameFix(holmes, 'x', null).updatedAt).toBe('string')
  })

  it('replaces or removes the line shown now, or adds one from here', () => {
    expect(replaceLineFix(holmes, 'A detective.')).toMatchObject({
      kind: 'line',
      data: { text: 'A detective.', through: { s: 2, end: true } },
      from: null,
    })
    expect(hideLineFix(holmes)).toMatchObject({ kind: 'line-hide', data: { through: { s: 2, end: true } } })
    expect(addLineFix(holmes, 'Plays the violin.', { s: 3, o: 120 })).toMatchObject({
      kind: 'line',
      data: { text: 'Plays the violin.' },
      from: { s: 3, o: 120 },
    })
    const noLine: RevealedEntry = { ...holmes, line: null }
    expect(replaceLineFix(noLine, 'x')).toBeNull()
    expect(hideLineFix(noLine)).toBeNull()
  })

  it('names the other entry of a merge or a new tie within the size limit', () => {
    const many: RevealedEntry = { ...watson, target: { key: 'watson', names: Array.from({ length: 50 }, (_, i) => `${'w'.repeat(190)}${i}`) } }
    const merge = mergeFix(holmes, many, null)
    expect(merge.data.into).toMatchObject({ key: 'watson' })
    expect(jsonByteLength(merge.data)).toBeLessThanOrEqual(STORY_GUIDE_FIX_DATA_MAX_BYTES)
    expect(addTieFix(holmes, 'friend_of', watson, null)).toMatchObject({
      kind: 'tie-add',
      data: { type: 'friend_of', b: { key: 'watson', names: ['john-watson', 'watson'] } },
    })
  })

  it('targets a tie by its key, with each side’s names in data', () => {
    const tie = guide.ties.find((candidate) => candidate.type === 'friend_of')!
    expect(hideTieFix(tie, holmes, watson)).toMatchObject({
      kind: 'tie-hide',
      target: { key: 'holmes|friend_of|watson', names: [] },
      data: { a: ['sherlock-holmes', 'holmes'], b: ['john-watson', 'watson'] },
    })
    expect(retypeTieFix(tie, 'rival_of', holmes, watson).data).toMatchObject({ type: 'rival_of' })
  })
})

describe('fix labels', () => {
  const t = (key: string, params?: Record<string, unknown>) => `${key}${params ? JSON.stringify(params) : ''}`
  const fix = (kind: string, key: string, data: Record<string, unknown> = {}, id = kind) => ({
    id,
    kind,
    target: { key, names: [] },
    data,
    from: null,
    updatedAt: `2026-01-01T00:00:0${id.length % 10}.000Z`,
    deleted: false,
  })

  it('finds the fixes that change an entry, ties included', () => {
    const fixes = [
      fix('rename', 'holmes', { name: 'X' }, 'a'),
      fix('tie-hide', 'holmes|friend_of|watson', {}, 'bb'),
      fix('rename', 'old-key', { name: 'Y' }, 'ccc'),
      fix('hide', 'baker-street', {}, 'dddd'),
    ]
    const found = fixesOfEntry(fixes, { ccc: 'the-detective' }, guide.entryByKey.get('holmes')!)
    expect(found.map((item) => item.id).sort()).toEqual(['a', 'bb'])
    expect(fixesOfEntry(fixes, { ccc: 'the-detective' }, guide.entryByKey.get('the-detective')!).map((item) => item.id)).toEqual(['ccc'])
  })

  it('describes each kind, and one it does not know', () => {
    expect(describeFix(t, fix('rename', 'holmes', { name: 'X' }))).toBe('bookorbitpp.storyGuideReader.fixHistory.rename{"name":"X"}')
    expect(describeFix(t, fix('tie-type', 'a|b_c|d', { type: 'unknown_type' }))).toContain('"type":"unknown type"')
    expect(describeFix(t, fix('future-kind', 'holmes'))).toBe('bookorbitpp.storyGuideReader.fixHistory.unknown')
  })
})
