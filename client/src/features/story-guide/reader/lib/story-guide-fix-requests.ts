import {
  STORY_GUIDE_FIX_DATA_MAX_BYTES,
  type PutStoryGuideFixRequest,
  type StoryGuideEntityKind,
  type StoryGuideFixData,
  type StoryGuideFixKind,
  type StoryGuideFixPosition,
  type StoryGuideFixTarget,
} from '@bookorbit/types'

import type { StoryGuideReaderPosition } from './story-guide-position'
import type { RevealedEntry, RevealedTie, StoryGuideTab } from './story-guide-reveal'
import { fitTarget } from './story-guide-targets'

/** Where a fix that adds something starts to show: from the reader's section on, or as early as it can. */
export type FixShowFrom = 'here' | 'start'

/** The reader's place as a fix's `from`, which shows it from the start of that section on. */
export function fixFrom(position: StoryGuideReaderPosition | null, showFrom: FixShowFrom): StoryGuideFixPosition | null {
  if (!position || showFrom === 'start') return null
  return { s: position.section, o: position.offset ?? 0 }
}

function fix(
  kind: StoryGuideFixKind,
  target: StoryGuideFixTarget,
  data: StoryGuideFixData,
  from: StoryGuideFixPosition | null = null,
): PutStoryGuideFixRequest {
  return { kind, target, data, from, updatedAt: new Date().toISOString() }
}

function fittedData(target: StoryGuideFixTarget, build: (fitted: StoryGuideFixTarget) => StoryGuideFixData): StoryGuideFixData {
  return fitTarget(target, build, STORY_GUIDE_FIX_DATA_MAX_BYTES) ?? build({ key: target.key, names: [] })
}

/** A tie target names the tie's key and no names; each side's names go in `data` to find it again. */
function tieSides(a: RevealedEntry, b: RevealedEntry): { a: string[]; b: string[] } {
  const half = Math.floor(STORY_GUIDE_FIX_DATA_MAX_BYTES / 2) - 64
  const side = (entry: RevealedEntry) => fitTarget(entry.target, (fitted) => fitted.names, half) ?? []
  return { a: side(a), b: side(b) }
}

export function renameFix(entry: RevealedEntry, name: string, from: StoryGuideFixPosition | null): PutStoryGuideFixRequest {
  return fix('rename', entry.target, { name: name.trim() }, from)
}

export function tabFix(entry: RevealedEntry, tab: StoryGuideTab): PutStoryGuideFixRequest {
  return fix('kind', entry.target, { kind: tab })
}

export function guideKindFix(entry: RevealedEntry, kind: StoryGuideEntityKind): PutStoryGuideFixRequest {
  return fix('guide-kind', entry.target, { kind })
}

/** Rewrites the line the reader sees now, from where that line starts. */
export function replaceLineFix(entry: RevealedEntry, text: string): PutStoryGuideFixRequest | null {
  if (!entry.line) return null
  return fix('line', entry.target, { text: text.trim(), through: entry.line.through })
}

/** Adds a line that holds from `from` on. */
export function addLineFix(entry: RevealedEntry, text: string, from: StoryGuideFixPosition): PutStoryGuideFixRequest {
  return fix('line', entry.target, { text: text.trim() }, from)
}

export function hideLineFix(entry: RevealedEntry): PutStoryGuideFixRequest | null {
  if (!entry.line) return null
  return fix('line-hide', entry.target, { through: entry.line.through })
}

export function hideEntryFix(entry: RevealedEntry): PutStoryGuideFixRequest {
  return fix('hide', entry.target, {})
}

export function mergeFix(entry: RevealedEntry, into: RevealedEntry, from: StoryGuideFixPosition | null): PutStoryGuideFixRequest {
  return fix(
    'merge',
    entry.target,
    fittedData(into.target, (fitted) => ({ into: fitted })),
    from,
  )
}

export function splitFix(entry: RevealedEntry, name: string): PutStoryGuideFixRequest {
  return fix('split', entry.target, { name })
}

export function hideTieFix(tie: RevealedTie, a: RevealedEntry, b: RevealedEntry): PutStoryGuideFixRequest {
  return fix('tie-hide', { key: tie.key, names: [] }, tieSides(a, b))
}

export function retypeTieFix(tie: RevealedTie, type: string, a: RevealedEntry, b: RevealedEntry): PutStoryGuideFixRequest {
  return fix('tie-type', { key: tie.key, names: [] }, { type, ...tieSides(a, b) })
}

/** A tie from `entry` to `other`, read as "entry <type> other". */
export function addTieFix(entry: RevealedEntry, type: string, other: RevealedEntry, from: StoryGuideFixPosition | null): PutStoryGuideFixRequest {
  return fix(
    'tie-add',
    entry.target,
    fittedData(other.target, (fitted) => ({ type, b: fitted })),
    from,
  )
}
