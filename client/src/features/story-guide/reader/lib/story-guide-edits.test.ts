import { describe, expect, it } from 'vitest'
import { STORY_EDIT_DATA_MAX_BYTES, type StoryEdit } from '@bookorbit/types'

import { applyStoryEdits, storyEditData } from './story-guide-edits'
import { storyGuideFixture } from './story-guide-fixture.test-helper'
import { revealStoryGuide } from './story-guide-reveal'
import { jsonByteLength } from './story-guide-targets'

const guide = () => revealStoryGuide(storyGuideFixture(), { section: 3, offset: 0, atEnd: false })

let clock = 0
function edit(kind: string, data: Record<string, unknown>, extra: Partial<StoryEdit> = {}): StoryEdit {
  clock += 1
  return {
    id: `id-${clock}`,
    kind,
    data,
    position: 0.2,
    updatedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, clock)).toISOString(),
    deleted: false,
    ...extra,
  }
}

describe('applyStoryEdits', () => {
  it('renames, moves and annotates entries for this reader only', () => {
    const revealed = guide()
    const personal = applyStoryEdits(revealed, [
      edit('rename', { target: { key: 'watson', names: ['watson'] }, name: 'The Doctor' }),
      edit('kind', { target: { key: 'baker-street', names: [] }, kind: 'term' }),
      edit('note', { target: { key: 'holmes', names: [] }, text: 'Plays the violin' }),
    ])
    expect(personal.entryByKey.get('watson')).toMatchObject({ name: 'The Doctor', edited: true })
    expect(personal.entryByKey.get('baker-street')!.tab).toBe('term')
    expect(personal.entryByKey.get('holmes')!.note).toBe('Plays the violin')
    expect(revealed.entryByKey.get('watson')!.name).toBe('Watson')
    expect(personal.editsByEntry.get(personal.entryByKey.get('watson')!)?.rename?.id).toBeDefined()
  })

  it('sets hidden entries and their ties apart', () => {
    const personal = applyStoryEdits(guide(), [edit('hide', { target: { key: 'watson', names: [] } })])
    expect(personal.entries.map((entry) => entry.key)).not.toContain('watson')
    expect(personal.hidden.map((entry) => entry.key)).toEqual(['watson'])
    expect(personal.ties.some((tie) => tie.b === 'watson')).toBe(false)
    expect(personal.entryByKey.get('watson')).toBeDefined()
  })

  it('finds an entry by its names when its key changed, and skips what it cannot find', () => {
    const personal = applyStoryEdits(guide(), [
      edit('rename', { target: { key: 'gone-key', names: ['Baker Street'] }, name: '221B' }),
      edit('rename', { target: { key: 'nobody', names: ['moriarty'] }, name: 'Spoiler' }),
      edit('rename', { target: 'broken', name: 'x' }),
    ])
    expect(personal.entryByKey.get('baker-street')!.name).toBe('221B')
    expect(personal.entries.map((entry) => entry.name)).not.toContain('Spoiler')
  })

  it('applies the latest edit of a kind, and ignores deleted and unknown ones', () => {
    const first = edit('rename', { target: { key: 'watson', names: [] }, name: 'First' })
    const second = edit('rename', { target: { key: 'watson', names: [] }, name: 'Second' })
    const personal = applyStoryEdits(guide(), [
      second,
      first,
      edit('rename', { target: { key: 'watson', names: [] }, name: 'Deleted' }, { deleted: true }),
      edit('sparkle', { target: { key: 'watson', names: [] } }),
    ])
    expect(personal.entryByKey.get('watson')!.name).toBe('Second')
  })
})

describe('storyEditData', () => {
  it('keeps as many target names as the size limit allows', () => {
    const names = Array.from({ length: 50 }, (_, index) => `${'name'.repeat(10)}-${index}`)
    const data = storyEditData({ key: 'holmes', names }, { text: 'n'.repeat(900) })!
    expect(jsonByteLength(data)).toBeLessThanOrEqual(STORY_EDIT_DATA_MAX_BYTES)
    expect((data.target as { names: string[] }).names.length).toBeGreaterThan(0)
    expect((data.target as { names: string[] }).names.length).toBeLessThan(50)
  })

  it('refuses fields that alone are too large', () => {
    expect(storyEditData({ key: 'holmes', names: [] }, { text: 'é'.repeat(STORY_EDIT_DATA_MAX_BYTES) })).toBeNull()
  })
})
