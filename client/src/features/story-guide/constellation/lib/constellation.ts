import type { StoryGuideAnchor } from '@bookorbit/types'
import { compareAnchors, type RevealedEntry, type RevealedTie, type StoryGuideTab } from '../../reader/lib/story-guide-reveal'

export const CONSTELLATION_LINKS = ['family', 'bonds', 'friends', 'enemies', 'other'] as const
export type ConstellationLink = (typeof CONSTELLATION_LINKS)[number]

/** Most names drawn at once: past this the sky is noise, and the guide's lists hold the rest. */
export const CONSTELLATION_NODE_LIMIT = 140

export interface ConstellationNode {
  key: string
  name: string
  tab: StoryGuideTab
  /** How many other names on the map it is tied to. */
  degree: number
  cluster: number
  x: number
  y: number
  radius: number
  at: StoryGuideAnchor
}

export interface ConstellationEdge {
  key: string
  a: ConstellationNode
  b: ConstellationNode
  /** Every kind of tie between the two, each from where the book first states it. */
  links: { link: ConstellationLink; at: StoryGuideAnchor }[]
}

export interface ConstellationCluster {
  key: string
  name: string
  x: number
  y: number
  radius: number
  at: StoryGuideAnchor
}

export interface Constellation {
  nodes: ConstellationNode[]
  edges: ConstellationEdge[]
  clusters: ConstellationCluster[]
  /** The map is centred on 0, 0 and reaches this far left and right, and up and down. */
  extent: { x: number; y: number }
  /** Names left off: they have no tie yet, or the map is full. */
  omitted: number
  /** Every place something new appears, in reading order: the replay's steps. */
  steps: StoryGuideAnchor[]
}

const RING_GAP = 54
const RING_SPACING = 50
const CLUSTER_GAP = 34

export function linkOfTie(tie: Pick<RevealedTie, 'type' | 'group'>): ConstellationLink {
  if (tie.group === 'family') return 'family'
  if (tie.group === 'love' || tie.group === 'bonds') return 'bonds'
  if (tie.type === 'friend_of') return 'friends'
  if (tie.type === 'enemy_of' || tie.type === 'rival_of') return 'enemies'
  return 'other'
}

function earlier(a: StoryGuideAnchor, b: StoryGuideAnchor): StoryGuideAnchor {
  return compareAnchors(a, b) <= 0 ? a : b
}

function later(a: StoryGuideAnchor, b: StoryGuideAnchor): StoryGuideAnchor {
  return compareAnchors(a, b) >= 0 ? a : b
}

/**
 * Each hub takes its free neighbours, busiest hub first, but leaves a neighbour nearly as busy as
 * itself to lead a group of its own. A name left over joins its busiest neighbour's group.
 */
function clusterKeys(order: string[], neighbours: Map<string, Set<string>>): Map<string, string> {
  const hubOf = new Map<string, string>()
  const degree = (key: string) => neighbours.get(key)!.size
  for (const key of order) {
    if (hubOf.has(key)) continue
    const free = [...neighbours.get(key)!].filter((other) => !hubOf.has(other) && degree(other) <= Math.max(2, degree(key) / 2))
    if (free.length < 2 && neighbours.get(key)!.size > free.length) continue
    hubOf.set(key, key)
    for (const other of free) hubOf.set(other, key)
  }
  const rank = new Map(order.map((key, index) => [key, index]))
  for (const key of order) {
    if (hubOf.has(key)) continue
    const best = [...neighbours.get(key)!].filter((other) => hubOf.has(other)).sort((a, b) => rank.get(a)! - rank.get(b)!)[0]
    hubOf.set(key, best ? hubOf.get(best)! : key)
  }
  return hubOf
}

function ringPositions(count: number): { angle: number; distance: number }[] {
  const places: { angle: number; distance: number }[] = []
  for (let ring = 1; places.length < count; ring++) {
    const distance = ring * RING_GAP
    const room = Math.max(1, Math.floor((2 * Math.PI * distance) / RING_SPACING))
    const onRing = Math.min(room, count - places.length)
    for (let index = 0; index < onRing; index++) {
      places.push({ angle: ((index + (ring % 2) / 2) / onRing) * 2 * Math.PI, distance: distance * (index % 2 ? 1 : 0.86) })
    }
  }
  return places
}

/**
 * Gives each member the free place on its group's rings nearest the way its ties to other groups
 * point, so lines between groups leave from the near side. Members with no such tie take what is left.
 */
function facingPlaces(
  keys: string[],
  places: { angle: number; distance: number }[],
  outward: (key: string) => number[],
): Map<string, { angle: number; distance: number }> {
  const free = new Set(places.map((_, index) => index))
  const placed = new Map<string, { angle: number; distance: number }>()
  const gap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
  const wants = keys.map((key) => {
    const angles = outward(key)
    if (angles.length === 0) return { key, angle: null }
    const x = angles.reduce((sum, angle) => sum + Math.cos(angle), 0)
    const y = angles.reduce((sum, angle) => sum + Math.sin(angle), 0)
    return { key, angle: Math.atan2(y, x) }
  })
  for (const { key, angle } of wants) {
    if (angle === null) continue
    const best = [...free].sort((a, b) => gap(places[a]!.angle, angle) - gap(places[b]!.angle, angle) || a - b)[0]!
    free.delete(best)
    placed.set(key, places[best]!)
  }
  for (const { key } of wants) {
    if (placed.has(key)) continue
    const next = Math.min(...free)
    free.delete(next)
    placed.set(key, places[next]!)
  }
  return placed
}

/** Biggest in the middle on a tall spiral, for a phone held upright; each next one at the first free spot along a spiral out from it. */
function placeClusters(radii: number[]): { x: number; y: number }[] {
  const placed: { x: number; y: number; radius: number }[] = []
  for (const radius of radii) {
    for (let step = 0; ; step++) {
      const angle = step * 0.35
      const distance = step * 3
      const x = Math.cos(angle) * distance * 0.6
      const y = Math.sin(angle) * distance
      if (placed.every((other) => Math.hypot(other.x - x, other.y - y) >= other.radius + radius + CLUSTER_GAP)) {
        placed.push({ x, y, radius })
        break
      }
    }
  }
  return placed
}

/**
 * The people, places and terms the reader has met that are tied to each other, laid out as groups
 * around the busiest names. The same guide always gives the same map, and it is built once for where
 * the reader is: the replay hides what comes later and never moves a name.
 */
export function buildConstellation(entries: readonly RevealedEntry[], ties: readonly RevealedTie[]): Constellation {
  const byKey = new Map(entries.map((entry) => [entry.key, entry]))
  const pairs = new Map<string, { a: string; b: string; links: Map<ConstellationLink, StoryGuideAnchor> }>()
  const allNeighbours = new Map<string, Set<string>>()
  for (const tie of ties) {
    if (tie.a === tie.b || !byKey.has(tie.a) || !byKey.has(tie.b)) continue
    const [a, b] = tie.a < tie.b ? [tie.a, tie.b] : [tie.b, tie.a]
    const key = `${a}|${b}`
    const pair = pairs.get(key) ?? { a, b, links: new Map<ConstellationLink, StoryGuideAnchor>() }
    const link = linkOfTie(tie)
    const held = pair.links.get(link)
    pair.links.set(link, held ? earlier(held, tie.source.at) : tie.source.at)
    pairs.set(key, pair)
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const) {
      const set = allNeighbours.get(from) ?? new Set<string>()
      allNeighbours.set(from, set.add(to))
    }
  }

  const byDegree = (counts: Map<string, Set<string>>) => (left: string, right: string) =>
    counts.get(right)!.size - counts.get(left)!.size || compareAnchors(byKey.get(left)!.firstAt, byKey.get(right)!.firstAt) || (left < right ? -1 : 1)
  const kept = new Set([...allNeighbours.keys()].sort(byDegree(allNeighbours)).slice(0, CONSTELLATION_NODE_LIMIT))
  const neighbours = new Map<string, Set<string>>()
  for (const key of kept) {
    const near = new Set([...allNeighbours.get(key)!].filter((other) => kept.has(other)))
    if (near.size > 0) neighbours.set(key, near)
  }
  const order = [...neighbours.keys()].sort(byDegree(neighbours))
  const hubOf = clusterKeys(order, neighbours)

  const members = new Map<string, string[]>()
  for (const key of order) {
    const hub = hubOf.get(key)!
    const list = members.get(hub) ?? []
    if (key === hub) list.unshift(key)
    else list.push(key)
    members.set(hub, list)
  }
  const groups = [...members.entries()].sort((a, b) => b[1].length - a[1].length || order.indexOf(a[0]) - order.indexOf(b[0]))
  const rings = groups.map(([, keys]) => ringPositions(keys.length - 1))
  const radii = rings.map((places) => Math.max(20, ...places.map((place) => place.distance)) + 14)
  const centres = placeClusters(radii)

  const groupOf = new Map(groups.flatMap(([, keys], cluster) => keys.map((key) => [key, cluster] as const)))
  const nodes = new Map<string, ConstellationNode>()
  const clusters: ConstellationCluster[] = []
  groups.forEach(([hub, keys], cluster) => {
    const centre = centres[cluster]!
    const others = keys.slice(1)
    const places = facingPlaces(others, rings[cluster]!, (key) =>
      [...neighbours.get(key)!].flatMap((other) => {
        const there = centres[groupOf.get(other)!]!
        return groupOf.get(other) === cluster ? [] : [Math.atan2(there.y - centre.y, there.x - centre.x)]
      }),
    )
    keys.forEach((key, index) => {
      const entry = byKey.get(key)!
      const degree = neighbours.get(key)!.size
      const place = index === 0 ? { angle: 0, distance: 0 } : places.get(key)!
      nodes.set(key, {
        key,
        name: entry.name,
        tab: entry.tab,
        degree,
        cluster,
        x: centre.x + Math.cos(place.angle) * place.distance,
        y: centre.y + Math.sin(place.angle) * place.distance,
        radius: Math.min(12, 4 + Math.sqrt(degree) * 1.7),
        at: entry.firstAt,
      })
    })
    if (others.length < 2) return
    // A group reads as one from its hub and a second member on.
    const second = others.map((key) => byKey.get(key)!.firstAt).reduce(earlier)
    const hubEntry = byKey.get(hub)!
    clusters.push({ key: hub, name: hubEntry.name, x: centre.x, y: centre.y, radius: radii[cluster]!, at: later(hubEntry.firstAt, second) })
  })

  const edges: ConstellationEdge[] = []
  for (const [key, pair] of pairs) {
    const a = nodes.get(pair.a)
    const b = nodes.get(pair.b)
    if (!a || !b) continue
    // A tie cannot show before both its ends do.
    const met = later(a.at, b.at)
    const links = [...pair.links].map(([link, at]) => ({ link, at: later(at, met) }))
    links.sort((left, right) => CONSTELLATION_LINKS.indexOf(left.link) - CONSTELLATION_LINKS.indexOf(right.link))
    edges.push({ key, a, b, links })
  }

  const list = [...nodes.values()]
  const anchors = [...list.map((node) => node.at), ...edges.flatMap((edge) => edge.links.map((link) => link.at))].sort(compareAnchors)
  const steps = anchors.filter((anchor, index) => index === 0 || compareAnchors(anchors[index - 1]!, anchor) !== 0)
  const reach = (axis: 'x' | 'y') => Math.max(150, ...centres.map((centre, index) => Math.abs(centre[axis]) + radii[index]!)) + 16
  const extent = { x: reach('x'), y: reach('y') }
  return { nodes: list, edges, clusters, extent, omitted: entries.length - list.length, steps }
}

export function isShownAt(at: StoryGuideAnchor, step: StoryGuideAnchor | null): boolean {
  return step === null || compareAnchors(at, step) <= 0
}

/** What the line between two names shows at a step: their closest tie stated by then, or nothing yet. */
export function linkAt(edge: ConstellationEdge, step: StoryGuideAnchor | null): ConstellationLink | null {
  return edge.links.find((link) => isShownAt(link.at, step))?.link ?? null
}
