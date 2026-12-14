import { STORY_GUIDE_TIE_FIX_KINDS, type StoryGuideFix, type StoryGuideFixKind } from '@bookorbit/types'

import type { RevealedEntry } from './story-guide-reveal'

type Translate = (key: string, params?: Record<string, unknown>) => string

const PREFIX = 'bookorbitpp.storyGuideReader'

function tieKeySides(key: string): { a: string; type: string; b: string } | null {
  const parts = key.split('|')
  return parts.length === 3 && parts.every(Boolean) ? { a: parts[0]!, type: parts[1]!, b: parts[2]! } : null
}

function isTieFix(fix: StoryGuideFix): boolean {
  return (STORY_GUIDE_TIE_FIX_KINDS as readonly string[]).includes(fix.kind)
}

/**
 * The live fixes that change an entry, newest first: those that target one of its keys now, ties
 * fixed between it and another entry, and fixes whose target is gone from the guide.
 */
export function fixesOfEntry(fixes: readonly StoryGuideFix[], rematched: Readonly<Record<string, string>>, entry: RevealedEntry): StoryGuideFix[] {
  const keys = new Set(entry.keys)
  return fixes
    .filter((fix) => {
      const key = rematched[fix.id] ?? fix.target.key
      if (!isTieFix(fix)) return keys.has(key)
      const sides = tieKeySides(key)
      return !!sides && (keys.has(sides.a) || keys.has(sides.b))
    })
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function tieTypeLabel(t: Translate, type: string, fallback: string): string {
  const key = `${PREFIX}.tieTypes.${type}`
  const label = t(key)
  return label === key ? fallback : label
}

/** One line saying what a fix does, for the list a fixer can undo from. */
export function describeFix(t: Translate, fix: StoryGuideFix): string {
  const data = fix.data
  switch (fix.kind as StoryGuideFixKind) {
    case 'rename':
      return t(`${PREFIX}.fixHistory.rename`, { name: text(data.name) })
    case 'kind':
      return t(`${PREFIX}.fixHistory.kind`, { list: t(`${PREFIX}.tabs.${text(data.kind)}`) })
    case 'guide-kind':
      return t(`${PREFIX}.fixHistory.guideKind`, { kind: t(`${PREFIX}.kinds.${text(data.kind)}`) })
    case 'merge':
      return t(`${PREFIX}.fixHistory.merge`)
    case 'split':
      return t(`${PREFIX}.fixHistory.split`, { name: text(data.name) })
    case 'hide':
      return t(`${PREFIX}.fixHistory.hide`)
    case 'line':
      return t(`${PREFIX}.fixHistory.line`, { text: text(data.text) })
    case 'line-hide':
      return t(`${PREFIX}.fixHistory.lineHide`)
    case 'tie-hide':
      return t(`${PREFIX}.fixHistory.tieHide`)
    case 'tie-type':
      return t(`${PREFIX}.fixHistory.tieType`, { type: tieTypeLabel(t, text(data.type), text(data.type).replace(/_/g, ' ')) })
    case 'tie-add':
      return t(`${PREFIX}.fixHistory.tieAdd`, { type: tieTypeLabel(t, text(data.type), text(data.type).replace(/_/g, ' ')) })
    default:
      return t(`${PREFIX}.fixHistory.unknown`)
  }
}
