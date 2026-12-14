import { STORY_GUIDE_TIE_GROUPS, type StoryGuideTieGroup } from '@bookorbit/types'

import { foldSearchText } from './story-guide-fold'
import { compareAnchors, type RevealedEntry, type RevealedSummary, type RevealedTie, type StoryGuideTab } from './story-guide-reveal'

export type StoryGuideSort = 'name' | 'appearance'

/** Most entries and summaries one search shows. */
export const SEARCH_ENTRY_LIMIT = 100
export const SEARCH_SUMMARY_LIMIT = 20

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

export function compareEntryNames(a: RevealedEntry, b: RevealedEntry): number {
  return collator.compare(a.name, b.name)
}

export function entriesOfTab(entries: readonly RevealedEntry[], tab: StoryGuideTab, sort: StoryGuideSort): RevealedEntry[] {
  const listed = entries.filter((entry) => entry.tab === tab)
  return sort === 'name' ? listed.sort(compareEntryNames) : listed.sort((a, b) => compareAnchors(a.firstAt, b.firstAt))
}

interface FoldedEntry {
  name: string
  aliases: string[]
  text: string
}

const foldedEntries = new WeakMap<RevealedEntry, FoldedEntry>()

function foldedOf(entry: RevealedEntry): FoldedEntry {
  let folded = foldedEntries.get(entry)
  if (!folded) {
    folded = {
      name: foldSearchText(entry.name),
      aliases: entry.aliases.map(foldSearchText),
      text: foldSearchText([entry.line?.text, entry.profile?.text, entry.note].filter(Boolean).join(' ')),
    }
    foldedEntries.set(entry, folded)
  }
  return folded
}

function startsWord(text: string, query: string): boolean {
  return text.startsWith(query) || text.includes(` ${query}`)
}

/** Lower is better; null when the entry does not match. */
function entryScore(entry: RevealedEntry, query: string): number | null {
  const folded = foldedOf(entry)
  if (folded.name === query) return 0
  if (folded.name.startsWith(query)) return 1
  if (startsWord(folded.name, query)) return 2
  if (folded.aliases.some((alias) => startsWord(alias, query))) return 3
  if (folded.name.includes(query) || folded.aliases.some((alias) => alias.includes(query))) return 4
  if (folded.text.includes(query)) return 5
  return null
}

const foldedSummaries = new WeakMap<RevealedSummary, string>()

function foldedSummary(summary: RevealedSummary): string {
  let folded = foldedSummaries.get(summary)
  if (folded === undefined) {
    folded = foldSearchText(`${summary.title ?? ''} ${summary.text}`)
    foldedSummaries.set(summary, folded)
  }
  return folded
}

export interface StoryGuideSearchResults {
  entries: RevealedEntry[]
  summaries: RevealedSummary[]
}

/** Names first, then what the guide says about them, then summaries with the latest first. */
export function searchGuide(entries: readonly RevealedEntry[], summaries: readonly RevealedSummary[], query: string): StoryGuideSearchResults {
  const folded = foldSearchText(query)
  if (!folded) return { entries: [], summaries: [] }
  const scored: { entry: RevealedEntry; score: number }[] = []
  for (const entry of entries) {
    const score = entryScore(entry, folded)
    if (score !== null) scored.push({ entry, score })
  }
  scored.sort((a, b) => a.score - b.score || compareEntryNames(a.entry, b.entry))
  const matchedSummaries: RevealedSummary[] = []
  for (let index = summaries.length - 1; index >= 0 && matchedSummaries.length < SEARCH_SUMMARY_LIMIT; index--) {
    const summary = summaries[index]!
    if (foldedSummary(summary).includes(folded)) matchedSummaries.push(summary)
  }
  return { entries: scored.slice(0, SEARCH_ENTRY_LIMIT).map(({ entry }) => entry), summaries: matchedSummaries }
}

export interface TieGroup {
  group: StoryGuideTieGroup | 'other'
  ties: RevealedTie[]
}

/** In the apps' order, with types this client does not know last. */
export function groupTies(ties: readonly RevealedTie[]): TieGroup[] {
  const byGroup = new Map<StoryGuideTieGroup | 'other', RevealedTie[]>()
  for (const tie of ties) {
    const group = tie.group ?? 'other'
    const list = byGroup.get(group)
    if (list) list.push(tie)
    else byGroup.set(group, [tie])
  }
  const order: (StoryGuideTieGroup | 'other')[] = [...STORY_GUIDE_TIE_GROUPS.map((info) => info.group), 'other']
  return order.filter((group) => byGroup.has(group)).map((group) => ({ group, ties: byGroup.get(group)! }))
}

export function tiesOf(ties: readonly RevealedTie[], entry: RevealedEntry): RevealedTie[] {
  return ties.filter((tie) => tie.a === entry.key || tie.b === entry.key)
}
