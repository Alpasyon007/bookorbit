import type { StoryGuidePayloadV1 } from '@bookorbit/types'

/**
 * A small guide for tests. Sections 2 to 4 hold the story. "The detective" turns out to be Holmes
 * at section 3, offset 500; Moriarty appears only in section 4.
 */
export function storyGuideFixture(): StoryGuidePayloadV1 {
  return {
    format: 1,
    textKey: 'text-key',
    pipeline: 'test',
    builtAt: '2026-01-01T00:00:00.000Z',
    language: 'en',
    models: {},
    coverage: 1,
    fixesRevision: 0,
    sections: [
      { s: 2, title: 'Chapter One', chars: 1000, h: 'aaaaaaaa' },
      { s: 3, title: 'Chapter Two', chars: 2000, h: 'bbbbbbbb' },
      { s: 4, title: null, chars: 500, h: 'cccccccc' },
    ],
    entities: [
      {
        key: 'holmes',
        name: 'Sherlock Holmes',
        kind: 'character',
        names: [
          { text: 'Holmes', at: { s: 2, o: 100, q: 'Holmes' } },
          { text: 'Sherlock Holmes', at: { s: 3, o: 50, q: 'Sherlock Holmes' } },
        ],
        joins: [
          {
            key: 'the-detective',
            name: 'the detective',
            names: [{ text: 'the detective', at: { s: 2, o: 10, q: 'the detective' } }],
            lines: [{ through: { s: 2, end: true }, text: 'A detective nobody has named.' }],
            at: { s: 3, o: 500, q: 'he was Holmes' },
          },
        ],
        lines: [
          { through: { s: 2, end: true }, text: 'A consulting detective.' },
          { through: { s: 3, end: true }, text: 'A consulting detective who solved the case.' },
        ],
        profiles: [{ through: { s: 3, end: true }, text: 'Holmes reads people at a glance and solves the case.' }],
        fixed: false,
      },
      {
        key: 'watson',
        name: 'John Watson',
        kind: 'character',
        names: [{ text: 'Watson', at: { s: 2, o: 200, q: 'Watson' } }],
        joins: [],
        lines: [{ through: { s: 2, end: true }, text: 'A doctor back from the war.' }],
        fixed: true,
      },
      {
        key: 'baker-street',
        name: 'Baker Street',
        kind: 'place',
        names: [{ text: 'Baker Street', at: { s: 2, o: 300, q: 'Baker Street' } }],
        joins: [],
        lines: [],
        fixed: false,
      },
      {
        key: 'moriarty',
        name: 'Moriarty',
        kind: 'character',
        names: [{ text: 'Moriarty', at: { s: 4, o: 10, q: 'Moriarty' } }],
        joins: [],
        lines: [{ through: { s: 4, end: true }, text: 'A villain.' }],
        fixed: false,
      },
      {
        key: 'deduction',
        name: 'Deduction',
        kind: 'idea',
        names: [{ text: 'deduction', at: { s: 3, o: 900, q: 'deduction' } }],
        joins: [],
        lines: [],
        fixed: false,
      },
    ],
    ties: [
      {
        key: 'holmes|friend_of|watson',
        a: 'holmes',
        type: 'friend_of',
        b: 'watson',
        label: 'friend of',
        at: { s: 2, o: 400, q: 'my friend Holmes' },
        quotes: [{ s: 2, o: 400, q: 'my friend Holmes' }],
        count: 3,
        fixed: false,
      },
      {
        key: 'holmes|enemy_of|moriarty',
        a: 'holmes',
        type: 'enemy_of',
        b: 'moriarty',
        label: 'enemy of',
        at: { s: 4, o: 20, q: 'his enemy' },
        quotes: [],
        count: 1,
        fixed: false,
      },
      {
        key: 'the-detective|lives_at|baker-street',
        a: 'the-detective',
        type: 'lives_at',
        b: 'baker-street',
        label: 'lives at',
        at: { s: 2, o: 350, q: 'lived at' },
        quotes: [],
        count: 1,
        fixed: false,
      },
    ],
    summaries: [
      { through: { s: 2, end: true }, text: 'Two men meet and take rooms together.' },
      { through: { s: 3, end: true }, text: 'They solve the case.' },
      { through: { s: 4, end: true }, text: 'A villain appears.' },
    ],
  }
}
