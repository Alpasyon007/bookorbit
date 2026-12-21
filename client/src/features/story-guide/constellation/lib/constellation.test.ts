import { describe, expect, it } from 'vitest'
import { storyGuideFixture } from '../../reader/lib/story-guide-fixture.test-helper'
import { revealStoryGuide, type RevealedEntry, type RevealedTie } from '../../reader/lib/story-guide-reveal'
import { buildConstellation, CONSTELLATION_NODE_LIMIT, isShownAt, linkAt } from './constellation'

function entry(key: string, offset: number): RevealedEntry {
  const firstAt = { s: 1, o: offset, q: key }
  return { key, name: key, tab: 'person', firstAt } as RevealedEntry
}

function tie(a: string, b: string, type: string, group: RevealedTie['group'], offset: number): RevealedTie {
  return { key: `${a}|${type}|${b}`, a, b, type, group, source: { at: { s: 1, o: offset, q: '' } } } as RevealedTie
}

describe('buildConstellation', () => {
  it('draws only what the reader has met', () => {
    const early = revealStoryGuide(storyGuideFixture(), { section: 3, offset: 600, atEnd: false })
    const map = buildConstellation(early.entries, early.ties)
    expect(map.nodes.map((node) => node.key).sort()).toEqual(['baker-street', 'holmes', 'watson'])
    expect(map.omitted).toBe(early.entries.length - 3)

    const late = revealStoryGuide(storyGuideFixture(), { section: 4, offset: null, atEnd: true })
    const full = buildConstellation(late.entries, late.ties)
    expect(full.nodes.some((node) => node.key === 'moriarty')).toBe(true)
    expect(full.clusters.map((cluster) => cluster.name)).toEqual(['Sherlock Holmes'])
  })

  it('shows one line for a pair and its closest tie stated by then', () => {
    const map = buildConstellation(
      [entry('a', 1), entry('b', 2)],
      [tie('a', 'b', 'enemy_of', 'friends-and-enemies', 10), tie('b', 'a', 'sibling_of', 'family', 90)],
    )
    expect(map.edges).toHaveLength(1)
    const [edge] = map.edges
    expect(linkAt(edge!, { s: 1, o: 5, q: '' })).toBeNull()
    expect(linkAt(edge!, { s: 1, o: 20, q: '' })).toBe('enemies')
    expect(linkAt(edge!, null)).toBe('family')
  })

  it('never shows a tie before both names', () => {
    const map = buildConstellation([entry('a', 1), entry('b', 50)], [tie('a', 'b', 'friend_of', 'friends-and-enemies', 10)])
    expect(linkAt(map.edges[0]!, { s: 1, o: 20, q: '' })).toBeNull()
    expect(isShownAt(map.nodes.find((node) => node.key === 'b')!.at, { s: 1, o: 20, q: '' })).toBe(false)
  })

  it('caps a crowded book, keeps names apart and gives the same map each time', () => {
    const entries = Array.from({ length: 400 }, (_, index) => entry(`n${index}`, index))
    const ties = entries.slice(1).map((item, index) => tie(`n${Math.floor(index / 7)}`, item.key, 'friend_of', 'friends-and-enemies', index + 1))
    const map = buildConstellation(entries, ties)
    expect(map.nodes.length).toBeLessThanOrEqual(CONSTELLATION_NODE_LIMIT)
    expect(map.nodes.length).toBeGreaterThan(50)
    let nearest = Infinity
    map.nodes.forEach((a, i) => map.nodes.slice(i + 1).forEach((b) => (nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.y - b.y)))))
    expect(nearest).toBeGreaterThan(20)
    expect(buildConstellation(entries, ties)).toEqual(map)
  })

  it('is empty without ties', () => {
    const map = buildConstellation([entry('a', 1)], [])
    expect(map.nodes).toEqual([])
    expect(map.steps).toEqual([])
    expect(map.omitted).toBe(1)
  })
})
