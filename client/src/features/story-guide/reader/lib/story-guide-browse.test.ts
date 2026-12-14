import { describe, expect, it } from 'vitest'

import { entriesOfTab, groupTies, searchGuide, tiesOf } from './story-guide-browse'
import { storyGuideFixture } from './story-guide-fixture.test-helper'
import { foldStoryGuideName } from './story-guide-fold'
import { revealStoryGuide } from './story-guide-reveal'

const guide = revealStoryGuide(storyGuideFixture(), { section: 5, offset: 0, atEnd: false })

describe('story guide browsing', () => {
  it('lists a tab by name or in the order met', () => {
    expect(entriesOfTab(guide.entries, 'person', 'name').map((entry) => entry.name)).toEqual(['Moriarty', 'Sherlock Holmes', 'Watson'])
    expect(entriesOfTab(guide.entries, 'person', 'appearance').map((entry) => entry.key)).toEqual(['holmes', 'watson', 'moriarty'])
    expect(entriesOfTab(guide.entries, 'term', 'name').map((entry) => entry.key)).toEqual(['deduction'])
  })

  it('searches names before what the guide says, ignoring case and accents', () => {
    expect(searchGuide(guide.entries, guide.summaries, 'WATSON').entries.map((entry) => entry.key)).toEqual(['watson'])
    expect(searchGuide(guide.entries, guide.summaries, 'détective').entries.map((entry) => entry.key)).toEqual(['holmes'])
    expect(searchGuide(guide.entries, guide.summaries, 'holm').entries[0]!.key).toBe('holmes')
    expect(searchGuide(guide.entries, guide.summaries, 'villain')).toMatchObject({
      entries: [{ key: 'moriarty' }],
      summaries: [{ text: 'A villain appears.' }],
    })
    expect(searchGuide(guide.entries, guide.summaries, '   ')).toEqual({ entries: [], summaries: [] })
  })

  it('groups ties in the apps’ order and finds an entry’s ties', () => {
    expect(groupTies(guide.ties).map((group) => group.group)).toEqual(['friends-and-enemies', 'lives-at'])
    expect(tiesOf(guide.ties, guide.entryByKey.get('watson')!).map((tie) => tie.type)).toEqual(['friend_of'])
  })

  it('folds names as the server does', () => {
    expect(foldStoryGuideName('  Sherlock  Holmes’s ')).toBe('sherlock-holmes')
    expect(foldStoryGuideName('Émile Zola!')).toBe('emile-zola')
    expect(foldStoryGuideName('...')).toBe('entry')
  })
})
