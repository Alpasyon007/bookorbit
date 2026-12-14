import { describe, expect, it } from 'vitest'

import { storyGuideFixture } from './story-guide-fixture.test-helper'
import type { StoryGuideReaderPosition } from './story-guide-position'
import { compareAnchors, isAnchorReached, revealStoryGuide, tabOfKind } from './story-guide-reveal'

function at(section: number, offset: number | null = null, atEnd = false): StoryGuideReaderPosition {
  return { section, offset, atEnd }
}

function names(position: StoryGuideReaderPosition): string[] {
  return revealStoryGuide(storyGuideFixture(), position).entries.map((entry) => entry.name)
}

describe('isAnchorReached', () => {
  it('counts earlier sections, and nothing later', () => {
    expect(isAnchorReached({ s: 2, o: 900, q: 'x' }, at(3))).toBe(true)
    expect(isAnchorReached({ s: 2, end: true }, at(3))).toBe(true)
    expect(isAnchorReached({ s: 4, o: 0, q: 'x' }, at(3, 5000, true))).toBe(false)
  })

  it('counts an offset in the current section once it is on screen', () => {
    expect(isAnchorReached({ s: 3, o: 100, q: 'x' }, at(3, 100))).toBe(true)
    expect(isAnchorReached({ s: 3, o: 101, q: 'x' }, at(3, 100))).toBe(false)
  })

  it('counts nothing in the current section without an offset, and its end only at the end', () => {
    expect(isAnchorReached({ s: 3, o: 0, q: 'x' }, at(3))).toBe(false)
    expect(isAnchorReached({ s: 3, end: true }, at(3, 1999))).toBe(false)
    expect(isAnchorReached({ s: 3, end: true }, at(3, 1999, true))).toBe(true)
    expect(isAnchorReached({ s: 3, o: 1999, q: 'x' }, at(3, null, true))).toBe(true)
  })

  it('counts nothing before the reader has a position', () => {
    expect(isAnchorReached({ s: 0, o: 0, q: 'x' }, null)).toBe(false)
  })
})

describe('compareAnchors', () => {
  it('puts a section end after every offset in it', () => {
    expect(compareAnchors({ s: 2, end: true }, { s: 2, o: 99999, q: '' })).toBeGreaterThan(0)
    expect(compareAnchors({ s: 2, end: true }, { s: 3, o: 0, q: '' })).toBeLessThan(0)
  })
})

describe('revealStoryGuide', () => {
  it('shows only entries the book has named so far, under the names used so far', () => {
    expect(names(at(2, 150))).toEqual(['the detective', 'Holmes'])
    expect(names(at(2, 250))).toEqual(['the detective', 'Holmes', 'Watson'])
  })

  it('keeps a join its own entry until the book says who it is', () => {
    const before = revealStoryGuide(storyGuideFixture(), at(3, 400))
    expect(before.entries.map((entry) => entry.key)).toEqual(['the-detective', 'holmes', 'watson', 'baker-street'])
    const holmes = before.entryByKey.get('holmes')!
    expect(holmes.name).toBe('Sherlock Holmes')
    expect(holmes.aliases).toEqual(['Holmes'])
    expect(holmes.merged).toEqual([])

    const after = revealStoryGuide(storyGuideFixture(), at(3, 500))
    const merged = after.entryByKey.get('holmes')!
    expect(after.entryByKey.get('the-detective')).toBe(merged)
    expect(merged.merged).toEqual([{ key: 'the-detective', name: 'the detective' }])
    expect(merged.aliases).toEqual(['the detective', 'Holmes'])
    expect(merged.keys).toEqual(['holmes', 'the-detective'])
    expect(after.entries.some((entry) => entry.key === 'the-detective')).toBe(false)
  })

  it('shows the last line that holds, and nothing before the first', () => {
    const early = revealStoryGuide(storyGuideFixture(), at(2, 900))
    expect(early.entryByKey.get('holmes')!.line).toBeNull()
    const chapterTwo = revealStoryGuide(storyGuideFixture(), at(3, 10))
    expect(chapterTwo.entryByKey.get('holmes')!.line?.text).toBe('A consulting detective.')
    expect(chapterTwo.entryByKey.get('holmes')!.profile).toBeNull()
    const later = revealStoryGuide(storyGuideFixture(), at(4, 0))
    expect(later.entryByKey.get('holmes')!.line?.text).toBe('A consulting detective who solved the case.')
    expect(later.entryByKey.get('holmes')!.profile?.text).toContain('solves the case')
  })

  it('shows a tie from its first quote, between the entries that show its sides', () => {
    const early = revealStoryGuide(storyGuideFixture(), at(2, 380))
    expect(early.ties.map((tie) => tie.key)).toEqual(['the-detective|lives_at|baker-street'])
    expect(early.ties[0]).toMatchObject({ a: 'the-detective', b: 'baker-street', group: 'lives-at', quote: 'lived at' })

    const merged = revealStoryGuide(storyGuideFixture(), at(3, 600))
    expect(merged.ties.map((tie) => [tie.a, tie.type, tie.b])).toEqual([
      ['holmes', 'friend_of', 'watson'],
      ['holmes', 'lives_at', 'baker-street'],
    ])
    expect(merged.ties[0]!.quote).toBe('my friend Holmes')
  })

  it('shows summaries of finished stretches only, with their section titles', () => {
    expect(revealStoryGuide(storyGuideFixture(), at(2, 999)).summaries).toEqual([])
    const guide = revealStoryGuide(storyGuideFixture(), at(5, 0))
    expect(guide.summaries.map((summary) => [summary.title, summary.number, summary.text])).toEqual([
      ['Chapter One', 1, 'Two men meet and take rooms together.'],
      ['Chapter Two', 2, 'They solve the case.'],
      [null, 3, 'A villain appears.'],
    ])
    expect(guide.sectionTitle).toBeNull()
    expect(revealStoryGuide(storyGuideFixture(), at(3, 0)).sectionTitle).toBe('Chapter Two')
  })

  it('targets fixes by key and every folded name', () => {
    const guide = revealStoryGuide(storyGuideFixture(), at(2, 150))
    expect(guide.entryByKey.get('holmes')!.target).toEqual({ key: 'holmes', names: ['sherlock-holmes', 'holmes'] })
    expect(guide.entryByKey.get('the-detective')!.target).toEqual({ key: 'the-detective', names: ['the-detective'] })
  })

  it('lists characters and groups as people, places as places, and the rest as terms', () => {
    expect(['character', 'group', 'place', 'event', 'object', 'idea', 'vehicle'].map(tabOfKind)).toEqual([
      'person',
      'person',
      'place',
      'term',
      'term',
      'term',
      'term',
    ])
  })
})
