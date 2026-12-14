import {
  STORY_GUIDE_FIX_NAME_MAX_LENGTH,
  STORY_GUIDE_FIX_NAMES_MAX,
  storyGuideTieType,
  type StoryGuideAnchor,
  type StoryGuideEntity,
  type StoryGuideFixTab,
  type StoryGuideFixTarget,
  type StoryGuideJoin,
  type StoryGuideLine,
  type StoryGuideName,
  type StoryGuidePayloadV1,
  type StoryGuideTie,
  type StoryGuideTieGroup,
} from '@bookorbit/types'

import { foldStoryGuideName } from './story-guide-fold'
import type { StoryGuideReaderPosition } from './story-guide-position'

/** The guide's lists, named as `kind` fixes name them. */
export type StoryGuideTab = StoryGuideFixTab

export interface RevealedEntry {
  /** The entity's key, or a join's while it is still an entry of its own. */
  key: string
  /** The entity it is, or later turns out to be. */
  entityKey: string
  isJoin: boolean
  name: string
  /** Its other names the reader has met, in reading order. */
  aliases: string[]
  kind: string
  tab: StoryGuideTab
  /** The short line that holds where the reader is. */
  line: StoryGuideLine | null
  /** The longer description that holds where the reader is. */
  profile: StoryGuideLine | null
  /** Entries the reader has learned are this one. */
  merged: { key: string; name: string }[]
  /** Every key that shows as this entry: its own and its merged joins'. */
  keys: string[]
  fixed: boolean
  /** Where the reader first met it. */
  firstAt: StoryGuideAnchor
  /** What a fix to it names: its key and folded names. */
  target: StoryGuideFixTarget
  /** The reader's own note, from their story edits. */
  note: string | null
  /** Changed by the reader's own story edits. */
  edited: boolean
}

export interface RevealedTie {
  key: string
  type: string
  group: StoryGuideTieGroup | null
  /** English fallback, read as "a <label> b". */
  label: string
  /** Keys of the entries that show each side. */
  a: string
  b: string
  /** The first quote that states it, exactly as in the book. */
  quote: string | null
  fixed: boolean
  source: StoryGuideTie
}

export interface RevealedSummary {
  /** Its place among the guide's summaries. */
  index: number
  s: number
  title: string | null
  /** The section's place among the story's sections, from 1. */
  number: number
  text: string
}

export interface RevealedGuide {
  /** In the order the reader met them. */
  entries: RevealedEntry[]
  /** Every key that shows, merged joins' included. */
  entryByKey: Map<string, RevealedEntry>
  ties: RevealedTie[]
  /** In reading order. */
  summaries: RevealedSummary[]
  /** The title of the section the reader is in, when the book names it. */
  sectionTitle: string | null
  coverage: number
}

export function tabOfKind(kind: string): StoryGuideTab {
  if (kind === 'character' || kind === 'group') return 'person'
  if (kind === 'place') return 'place'
  return 'term'
}

/** Earlier anchors first; an end anchor comes after every offset in its section. */
export function compareAnchors(a: StoryGuideAnchor, b: StoryGuideAnchor): number {
  if (a.s !== b.s) return a.s - b.s
  const at = (anchor: StoryGuideAnchor) => ('end' in anchor ? Number.POSITIVE_INFINITY : anchor.o)
  const diff = at(a) - at(b)
  return Number.isNaN(diff) ? 0 : diff
}

/**
 * Whether the reader has come to a place. Within the reader's own section an offset counts once
 * it is on screen, and the section's end once nothing is left after the screen; without an offset
 * nothing in that section counts yet.
 */
export function isAnchorReached(anchor: StoryGuideAnchor, position: StoryGuideReaderPosition | null): boolean {
  if (!position) return false
  if (position.section !== anchor.s) return position.section > anchor.s
  if ('end' in anchor) return position.atEnd
  return position.atEnd || (position.offset !== null && position.offset >= anchor.o)
}

function reachedNames(names: readonly StoryGuideName[], position: StoryGuideReaderPosition): StoryGuideName[] {
  return names.filter((name) => isAnchorReached(name.at, position)).sort((a, b) => compareAnchors(a.at, b.at))
}

/** The last line whose place the reader has passed; nothing before the first. */
function reachedLine(lines: readonly StoryGuideLine[] | undefined, position: StoryGuideReaderPosition): StoryGuideLine | null {
  let last: StoryGuideLine | null = null
  for (const line of lines ?? []) {
    if (isAnchorReached(line.through, position) && (!last || compareAnchors(line.through, last.through) >= 0)) last = line
  }
  return last
}

/** The main name once the book has used it, otherwise the latest name the reader has met. */
function displayName(main: string, reached: readonly StoryGuideName[]): string {
  const folded = foldStoryGuideName(main)
  if (reached.some((name) => foldStoryGuideName(name.text) === folded)) return main
  return reached.at(-1)?.text ?? main
}

function aliasesOf(name: string, reached: readonly StoryGuideName[]): string[] {
  const seen = new Set([foldStoryGuideName(name)])
  const aliases: string[] = []
  for (const entry of reached) {
    const folded = foldStoryGuideName(entry.text)
    if (seen.has(folded)) continue
    seen.add(folded)
    aliases.push(entry.text)
  }
  return aliases
}

/** The folded names a fix sends to find its target again after a Rebuild, within the server's limits. */
export function fixTargetOf(key: string, main: string, names: readonly StoryGuideName[]): StoryGuideFixTarget {
  const folded = new Set<string>()
  for (const text of [main, ...names.map((name) => name.text)]) {
    if (folded.size >= STORY_GUIDE_FIX_NAMES_MAX) break
    folded.add(foldStoryGuideName(text).slice(0, STORY_GUIDE_FIX_NAME_MAX_LENGTH))
  }
  return { key, names: [...folded] }
}

function joinEntry(entity: StoryGuideEntity, join: StoryGuideJoin, reached: StoryGuideName[], position: StoryGuideReaderPosition): RevealedEntry {
  const name = displayName(join.name, reached)
  return {
    key: join.key,
    entityKey: entity.key,
    isJoin: true,
    name,
    aliases: aliasesOf(name, reached),
    kind: entity.kind,
    tab: tabOfKind(entity.kind),
    line: reachedLine(join.lines, position),
    profile: reachedLine(join.profiles, position),
    merged: [],
    keys: [join.key],
    fixed: false,
    firstAt: reached[0]!.at,
    target: fixTargetOf(join.key, join.name, join.names),
    note: null,
    edited: false,
  }
}

function entityEntry(
  entity: StoryGuideEntity,
  own: StoryGuideName[],
  mergedJoins: { join: StoryGuideJoin; reached: StoryGuideName[] }[],
  position: StoryGuideReaderPosition,
): RevealedEntry | null {
  const all = [...own, ...mergedJoins.flatMap((merged) => merged.reached)].sort((a, b) => compareAnchors(a.at, b.at))
  if (all.length === 0) return null
  const name = displayName(entity.name, all)
  return {
    key: entity.key,
    entityKey: entity.key,
    isJoin: false,
    name,
    aliases: aliasesOf(name, all),
    kind: entity.kind,
    tab: tabOfKind(entity.kind),
    line: reachedLine(entity.lines, position),
    profile: reachedLine(entity.profiles, position),
    merged: mergedJoins
      .filter((merged) => merged.reached.length > 0)
      .map(({ join, reached }) => ({ key: join.key, name: displayName(join.name, reached) })),
    keys: [entity.key, ...mergedJoins.map((merged) => merged.join.key)],
    fixed: entity.fixed,
    firstAt: all[0]!.at,
    target: fixTargetOf(entity.key, entity.name, entity.names),
    note: null,
    edited: false,
  }
}

function revealTie(tie: StoryGuideTie, entryByKey: Map<string, RevealedEntry>, position: StoryGuideReaderPosition): RevealedTie | null {
  if (!isAnchorReached(tie.at, position)) return null
  const a = entryByKey.get(tie.a)
  const b = entryByKey.get(tie.b)
  if (!a || !b || a === b) return null
  const quoted = [tie.at, ...(tie.quotes ?? [])].find((anchor) => 'q' in anchor && anchor.q && isAnchorReached(anchor, position))
  return {
    key: tie.key,
    type: tie.type,
    group: storyGuideTieType(tie.type)?.group ?? null,
    label: storyGuideTieType(tie.type)?.label ?? tie.label,
    a: a.key,
    b: b.key,
    quote: quoted && 'q' in quoted ? quoted.q : null,
    fixed: tie.fixed,
    source: tie,
  }
}

/**
 * What a reader at `position` may see of a guide: entries once the book has named them, under the
 * names it has used so far, with the lines and descriptions that hold there; a join stays its own
 * entry until the book says who it is; ties from their first quote; summaries of finished stretches.
 */
export function revealStoryGuide(payload: StoryGuidePayloadV1, position: StoryGuideReaderPosition): RevealedGuide {
  const entries: RevealedEntry[] = []
  const entryByKey = new Map<string, RevealedEntry>()

  for (const entity of payload.entities) {
    const mergedJoins: { join: StoryGuideJoin; reached: StoryGuideName[] }[] = []
    for (const join of entity.joins ?? []) {
      const reached = reachedNames(join.names, position)
      if (isAnchorReached(join.at, position)) {
        mergedJoins.push({ join, reached })
        continue
      }
      if (reached.length === 0) continue
      const entry = joinEntry(entity, join, reached, position)
      entries.push(entry)
      entryByKey.set(entry.key, entry)
    }
    const entry = entityEntry(entity, reachedNames(entity.names, position), mergedJoins, position)
    if (!entry) continue
    entries.push(entry)
    for (const key of entry.keys) entryByKey.set(key, entry)
  }
  entries.sort((a, b) => compareAnchors(a.firstAt, b.firstAt))

  const ties: RevealedTie[] = []
  for (const tie of payload.ties) {
    const revealed = revealTie(tie, entryByKey, position)
    if (revealed) ties.push(revealed)
  }

  const sectionInfo = new Map(payload.sections.map((section, index) => [section.s, { title: section.title, number: index + 1 }]))
  const summaries: RevealedSummary[] = []
  for (const [index, line] of (payload.summaries ?? []).entries()) {
    if (!isAnchorReached(line.through, position)) continue
    const info = sectionInfo.get(line.through.s)
    summaries.push({ index, s: line.through.s, title: info?.title ?? null, number: info?.number ?? line.through.s + 1, text: line.text })
  }

  return {
    entries,
    entryByKey,
    ties,
    summaries,
    sectionTitle: sectionInfo.get(position.section)?.title ?? null,
    coverage: payload.coverage,
  }
}
