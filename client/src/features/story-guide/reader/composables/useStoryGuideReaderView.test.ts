import { effectScope, nextTick, shallowRef } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { applyStoryEdits, type PersonalGuide } from '../lib/story-guide-edits'
import { storyGuideFixture } from '../lib/story-guide-fixture.test-helper'
import { revealStoryGuide } from '../lib/story-guide-reveal'
import { STORY_GUIDE_SEARCH_DEBOUNCE_MS, useStoryGuideReaderView } from './useStoryGuideReaderView'

const scopes: ReturnType<typeof effectScope>[] = []

function setup(section: number) {
  const guide = shallowRef<PersonalGuide | null>(applyStoryEdits(revealStoryGuide(storyGuideFixture(), { section, offset: null, atEnd: false }), []))
  const scope = effectScope()
  scopes.push(scope)
  return { guide, view: scope.run(() => useStoryGuideReaderView(guide))! }
}

afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.stop())
  vi.useRealTimers()
})

describe('useStoryGuideReaderView', () => {
  it('counts each list and offers the story once a summary is reached', () => {
    expect(setup(2).view.sections.value).toEqual(['person', 'place', 'term', 'ties'])
    const { view } = setup(5)
    expect(view.sections.value).toEqual(['person', 'place', 'term', 'ties', 'story'])
    expect(view.counts.value).toEqual({ person: 3, place: 1, term: 1, ties: 3, story: 3 })
    expect(view.story.value.map((summary) => summary.text)[0]).toBe('A villain appears.')
  })

  it('walks from entry to entry and back, and closes one the reader has not reached', () => {
    const { guide, view } = setup(5)
    view.openEntry('holmes')
    view.openEntry('watson')
    expect(view.selected.value?.key).toBe('watson')
    expect(view.selectedTies.value.map((tie) => tie.type)).toEqual(['friend_of'])
    view.back()
    expect(view.selected.value?.key).toBe('holmes')
    view.openEntry('moriarty')
    guide.value = applyStoryEdits(revealStoryGuide(storyGuideFixture(), { section: 3, offset: null, atEnd: false }), [])
    expect(view.selected.value).toBeNull()
    view.selectSection('place')
    expect(view.entries.value.map((entry) => entry.key)).toEqual(['baker-street'])
  })

  it('leaves an open entry when a new search starts', async () => {
    vi.useFakeTimers()
    const { view } = setup(5)
    view.openEntry('holmes')
    view.query.value = 'bak'
    await nextTick()
    vi.advanceTimersByTime(STORY_GUIDE_SEARCH_DEBOUNCE_MS)
    await nextTick()
    expect(view.selected.value).toBeNull()
    expect(view.results.value?.entries.map((entry) => entry.key)).toEqual(['baker-street'])
  })
})
