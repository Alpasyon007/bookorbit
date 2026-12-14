import { STORY_EDIT_DATA_MAX_BYTES, STORY_GUIDE_FIX_TABS, type StoryEdit, type StoryGuideFixTarget } from '@bookorbit/types'

import { foldStoryGuideName } from './story-guide-fold'
import type { RevealedEntry, RevealedGuide, StoryGuideTab } from './story-guide-reveal'
import { fitTarget } from './story-guide-targets'

/**
 * The reader's own story edits, as this client writes them. Each names its entry the way a fix
 * names its target, so it finds the entry again after a Rebuild.
 *
 * - `rename`: `{ target, name }`
 * - `kind`: `{ target, kind: "person" | "place" | "term" }`, the list it shows in
 * - `hide`: `{ target }`
 * - `note`: `{ target, text }`
 */
export const STORY_EDIT_KINDS = ['rename', 'kind', 'hide', 'note'] as const
export type StoryEditKind = (typeof STORY_EDIT_KINDS)[number]

export const STORY_EDIT_NAME_MAX_LENGTH = 200
export const STORY_EDIT_NOTE_MAX_LENGTH = 1000

/**
 * An edit's `data`: its own fields and the entry's target, with as many names as the server's size
 * limit leaves room for; null when the fields alone are too large.
 */
export function storyEditData(target: StoryGuideFixTarget, fields: Record<string, unknown> = {}): Record<string, unknown> | null {
  return fitTarget(target, (fitted) => ({ ...fields, target: fitted }), STORY_EDIT_DATA_MAX_BYTES)
}

export interface PersonalGuide extends RevealedGuide {
  /** Entries the reader hid, in the order met. */
  hidden: RevealedEntry[]
  /** Each shown or hidden entry's live edits, latest per kind. */
  editsByEntry: Map<RevealedEntry, Partial<Record<StoryEditKind, StoryEdit>>>
}

function isEditKind(kind: string): kind is StoryEditKind {
  return (STORY_EDIT_KINDS as readonly string[]).includes(kind)
}

function targetOf(edit: StoryEdit): StoryGuideFixTarget | null {
  const target = edit.data.target as { key?: unknown; names?: unknown } | undefined
  if (!target || typeof target.key !== 'string') return null
  const names = Array.isArray(target.names) ? target.names.filter((name): name is string => typeof name === 'string') : []
  return { key: target.key, names }
}

/** Finds an entry by key, then by the one entry holding most of the target's names. */
function locator(guide: RevealedGuide): (target: StoryGuideFixTarget) => RevealedEntry | null {
  const byName = new Map<string, RevealedEntry[]>()
  for (const entry of guide.entries) {
    for (const name of entry.target.names) byName.set(name, [...(byName.get(name) ?? []), entry])
  }
  return (target) => {
    const exact = guide.entryByKey.get(target.key)
    if (exact) return exact
    const scores = new Map<RevealedEntry, number>()
    for (const name of new Set(target.names.map(foldStoryGuideName))) {
      for (const entry of byName.get(name) ?? []) scores.set(entry, (scores.get(entry) ?? 0) + 1)
    }
    let best: RevealedEntry | null = null
    let bestScore = 0
    let tied = false
    for (const [entry, score] of scores) {
      if (score > bestScore) {
        best = entry
        bestScore = score
        tied = false
      } else if (score === bestScore) tied = true
    }
    return tied ? null : best
  }
}

function stringField(data: Record<string, unknown>, field: string): string | null {
  const value = data[field]
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/**
 * The guide as this reader keeps it: their names, lists and notes over what the guide says, and
 * their hidden entries set apart. Edits apply only to entries the reader has already met, so they
 * reveal nothing; an edit whose entry is not found is kept and skipped.
 */
export function applyStoryEdits(guide: RevealedGuide, edits: readonly StoryEdit[]): PersonalGuide {
  const locate = locator(guide)
  const copies = new Map<RevealedEntry, RevealedEntry>()
  const latest = new Map<RevealedEntry, Partial<Record<StoryEditKind, StoryEdit>>>()
  const ordered = edits.filter((edit) => !edit.deleted && isEditKind(edit.kind)).sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt))

  for (const edit of ordered) {
    const target = targetOf(edit)
    const original = target ? locate(target) : null
    if (!original) continue
    const kinds = latest.get(original) ?? {}
    kinds[edit.kind as StoryEditKind] = edit
    latest.set(original, kinds)
  }

  const hiddenOriginals = new Set<RevealedEntry>()
  for (const [original, kinds] of latest) {
    const copy: RevealedEntry = { ...original, edited: true }
    const name = kinds.rename ? stringField(kinds.rename.data, 'name') : null
    if (name) copy.name = name.slice(0, STORY_EDIT_NAME_MAX_LENGTH)
    const tab = kinds.kind ? stringField(kinds.kind.data, 'kind') : null
    if (tab && (STORY_GUIDE_FIX_TABS as readonly string[]).includes(tab)) copy.tab = tab as StoryGuideTab
    const note = kinds.note ? stringField(kinds.note.data, 'text') : null
    if (note) copy.note = note.slice(0, STORY_EDIT_NOTE_MAX_LENGTH)
    if (kinds.hide) hiddenOriginals.add(original)
    copies.set(original, copy)
  }

  const swap = (entry: RevealedEntry) => copies.get(entry) ?? entry
  const entryByKey = new Map<string, RevealedEntry>()
  for (const [key, entry] of guide.entryByKey) entryByKey.set(key, swap(entry))
  const editsByEntry = new Map<RevealedEntry, Partial<Record<StoryEditKind, StoryEdit>>>()
  for (const [original, kinds] of latest) editsByEntry.set(swap(original), kinds)

  const hiddenKeys = new Set([...hiddenOriginals].flatMap((entry) => entry.keys))
  return {
    ...guide,
    entries: guide.entries.filter((entry) => !hiddenOriginals.has(entry)).map(swap),
    hidden: guide.entries.filter((entry) => hiddenOriginals.has(entry)).map(swap),
    entryByKey,
    ties: guide.ties.filter((tie) => !hiddenKeys.has(tie.a) && !hiddenKeys.has(tie.b)),
    editsByEntry,
  }
}
