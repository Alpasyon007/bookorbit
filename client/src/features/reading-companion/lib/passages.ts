import { READING_HELP_MAX_PASSAGE_LENGTH, READING_HELP_MAX_PASSAGES, READING_HELP_MAX_TOTAL_LENGTH } from '@bookorbit/types'

/**
 * Picks the passages a reading-help request carries. Everything here works on text the reader has
 * already read: callers hand in text that ends at the page on screen, so nothing chosen can spoil
 * what comes after it.
 */

/** Rough characters per token, used to turn the server's token allowance into characters. */
const CHARS_PER_TOKEN = 4
const CJK_CHARS_PER_TOKEN = 1.5
const CJK_LANGUAGES = new Set(['zh', 'ja', 'ko'])

/** Of the passages about a term, how many come from where it first appears and from the middle. */
const FIRST_MENTIONS = 2
const MIDDLE_MENTIONS = 6
/** A passage about a term stays near this size so many mentions fit in one request. */
const MIN_WINDOW = 300
const MAX_WINDOW = 2_400
/** Below this, a term that matches almost nothing also tries its longest word. */
const FEW_MENTIONS = 3
const MIN_FALLBACK_WORD = 4

/** Characters one request may carry, from the server's token allowance and the book's language. */
export function passageCharBudget(passageTokens: number, language: string): number {
  const base = language.toLowerCase().split('-')[0] ?? ''
  const perToken = CJK_LANGUAGES.has(base) ? CJK_CHARS_PER_TOKEN : CHARS_PER_TOKEN
  const chars = Math.floor(Math.max(1, passageTokens) * perToken)
  return Math.max(1_000, Math.min(chars, READING_HELP_MAX_TOTAL_LENGTH))
}

/** Plain text with one paragraph per line: spaces collapsed, blank lines dropped. */
export function normalizeText(text: string): string {
  return text
    .replace(/ /g, ' ')
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t\f\v\r​]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n')
}

export function paragraphsOf(text: string): string[] {
  return normalizeText(text)
    .split('\n')
    .filter((line) => line.length > 0)
}

/**
 * The last stretch read, word for word, for a `recap-stop`: at most `maxChars`, starting at a
 * paragraph or sentence so the model does not open on half a sentence. Null when nothing was read.
 */
export function stopPassage(readText: string, maxChars: number): string | null {
  const text = normalizeText(readText)
  if (!text) return null
  const limit = Math.min(maxChars, READING_HELP_MAX_PASSAGE_LENGTH)
  if (text.length <= limit) return text
  return startAtBoundary(text.slice(text.length - limit))
}

/**
 * A finished chapter cut into pieces for `recap-note`, each within `maxChars`, split between
 * paragraphs where it can. A chapter longer than `maxPieces` pieces keeps pieces spread across it,
 * always the first and the last, so the cost of one chapter stays bounded.
 */
export function notePieces(chapterText: string, maxChars: number, maxPieces: number): string[] {
  const limit = Math.min(maxChars, READING_HELP_MAX_PASSAGE_LENGTH)
  const pieces: string[] = []
  let current = ''
  for (const paragraph of paragraphsOf(chapterText)) {
    for (const part of splitLong(paragraph, limit)) {
      if (current && current.length + 1 + part.length > limit) {
        pieces.push(current)
        current = ''
      }
      current = current ? `${current}\n${part}` : part
    }
  }
  if (current) pieces.push(current)
  return spread(pieces, Math.max(1, maxPieces))
}

export interface MentionOptions {
  /** Characters all passages may use together. */
  budget: number
}

/**
 * Passages about `term` from everything read so far, for a `term` request with the `book` scope:
 * where it first appears, a few from the middle and most from where the reader is now, in reading
 * order. Empty when the term does not appear in the text at all.
 */
export function termPassages(stretches: string[], term: string, { budget }: MentionOptions): string[] {
  const paragraphs = stretches.flatMap(paragraphsOf)
  return mentionPassages(paragraphs, term, budget)
}

/**
 * Passages about `term` from the chapter on screen up to the reader's page, for a `term` request
 * with the `chapter` scope. Empty when the term has not come up in the chapter yet.
 */
export function chapterPassages(chapterText: string, term: string, { budget }: MentionOptions): string[] {
  return mentionPassages(paragraphsOf(chapterText), term, budget)
}

/** Whether `term` is something worth asking about: a name or a short phrase, not a paragraph. */
export function cleanTerm(raw: string, maxLength: number): string | null {
  const term = raw.replace(/\s+/g, ' ').trim()
  if (!term) return null
  if (term.length <= maxLength) return term
  const cut = term.slice(0, maxLength)
  const space = cut.lastIndexOf(' ')
  return (space > maxLength / 2 ? cut.slice(0, space) : cut).trim()
}

function mentionPassages(paragraphs: string[], term: string, budget: number): string[] {
  const matchers = termMatchers(term)
  if (matchers.length === 0 || paragraphs.length === 0) return []

  let hits = findHits(paragraphs, matchers[0]!)
  if (hits.length < FEW_MENTIONS && matchers.length > 1) {
    const wider = findHits(paragraphs, matchers[1]!)
    hits = [...new Set([...hits, ...wider])].sort((a, b) => a - b)
  }
  if (hits.length === 0) return []

  const chosen = chooseMentions(hits)
  const window = Math.max(MIN_WINDOW, Math.min(MAX_WINDOW, Math.floor(budget / chosen.length)))
  const passages = mergeWindows(chosen.map((index) => windowAround(paragraphs, index, window, matchers)))
  return fitBudget(passages, budget)
}

/** The exact term first; for a phrase, its longest word as a looser second try. */
function termMatchers(term: string): RegExp[] {
  const cleaned = term.trim()
  if (!cleaned) return []
  const matchers = [wordRegExp(cleaned)]
  const words = cleaned.split(/[^\p{L}\p{N}'’-]+/u).filter((word) => word.length >= MIN_FALLBACK_WORD)
  if (words.length > 1) {
    const longest = [...words].sort((a, b) => b.length - a.length)[0]!
    matchers.push(wordRegExp(longest))
  }
  return matchers
}

function wordRegExp(text: string): RegExp {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu')
}

function findHits(paragraphs: string[], matcher: RegExp): number[] {
  const hits: number[] = []
  paragraphs.forEach((paragraph, index) => {
    if (matcher.test(paragraph)) hits.push(index)
  })
  return hits
}

/** First mentions, a few spread through the middle, and the rest from the latest ones. */
function chooseMentions(hits: number[]): number[] {
  if (hits.length <= READING_HELP_MAX_PASSAGES) return hits
  const latestCount = READING_HELP_MAX_PASSAGES - FIRST_MENTIONS - MIDDLE_MENTIONS
  const first = hits.slice(0, FIRST_MENTIONS)
  const latest = hits.slice(hits.length - latestCount)
  const middle = spread(hits.slice(FIRST_MENTIONS, hits.length - latestCount), MIDDLE_MENTIONS)
  return [...new Set([...first, ...middle, ...latest])].sort((a, b) => a - b)
}

interface Window {
  start: number
  end: number
  text: string
}

/** The paragraph with the mention, with the ones before it for context while they fit. */
function windowAround(paragraphs: string[], index: number, size: number, matchers: RegExp[]): Window {
  const own = paragraphs[index]!
  if (own.length >= size) return { start: index, end: index, text: aroundMatch(own, size, matchers) }
  let start = index
  let length = own.length
  while (start > 0 && length + 1 + paragraphs[start - 1]!.length <= size) {
    start -= 1
    length += 1 + paragraphs[start]!.length
  }
  return { start, end: index, text: paragraphs.slice(start, index + 1).join('\n') }
}

/** A long paragraph cut to `size` around its first match, on word boundaries. */
function aroundMatch(paragraph: string, size: number, matchers: RegExp[]): string {
  const at = matchers.map((matcher) => paragraph.search(matcher)).find((position) => position >= 0) ?? 0
  let start = Math.max(0, at - Math.floor(size / 2))
  const end = Math.min(paragraph.length, start + size)
  start = Math.max(0, end - size)
  let text = paragraph.slice(start, end)
  if (start > 0) text = text.replace(/^\S*\s+/, '')
  if (end < paragraph.length) text = text.replace(/\s+\S*$/, '')
  return text.trim()
}

/** Windows that touch or overlap become one passage, while it stays within the passage limit. */
function mergeWindows(windows: Window[]): string[] {
  const merged: Window[] = []
  for (const window of windows) {
    const last = merged[merged.length - 1]
    if (last && window.start <= last.end + 1 && last.text.length + 1 + window.text.length <= READING_HELP_MAX_PASSAGE_LENGTH) {
      const overlap = Math.max(0, last.end - window.start + 1)
      const fresh = window.text.split('\n').slice(overlap).join('\n')
      last.text = fresh ? `${last.text}\n${fresh}` : last.text
      last.end = Math.max(last.end, window.end)
      continue
    }
    merged.push({ ...window })
  }
  return merged.map((window) => window.text.slice(0, READING_HELP_MAX_PASSAGE_LENGTH))
}

/**
 * Drops passages after the first and before the latest until all of them fit `budget`: the first
 * mention and the latest ones matter most to "who is this, and what is happening with them now".
 */
function fitBudget(passages: string[], budget: number): string[] {
  const kept = [...passages]
  const total = () => kept.reduce((sum, passage) => sum + passage.length, 0)
  while (kept.length > 2 && total() > budget) kept.splice(Math.max(1, Math.floor(kept.length / 3)), 1)
  if (total() <= budget) return kept
  const share = Math.max(MIN_WINDOW, Math.floor(budget / kept.length))
  return kept.map((passage) => (passage.length > share ? startAtBoundary(passage.slice(passage.length - share)) : passage))
}

/** `count` items spread evenly across `items`, always the first and the last. */
function spread<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items
  if (count === 1) return [items[items.length - 1]!]
  const step = (items.length - 1) / (count - 1)
  const picked = new Set<number>()
  for (let i = 0; i < count; i++) picked.add(Math.round(i * step))
  return [...picked].sort((a, b) => a - b).map((index) => items[index]!)
}

function splitLong(paragraph: string, limit: number): string[] {
  if (paragraph.length <= limit) return [paragraph]
  const parts: string[] = []
  let rest = paragraph
  while (rest.length > limit) {
    const cut = rest.lastIndexOf(' ', limit)
    const at = cut > limit / 2 ? cut : limit
    parts.push(rest.slice(0, at).trim())
    rest = rest.slice(at).trim()
  }
  if (rest) parts.push(rest)
  return parts
}

/** Text cut from the middle of a book, started at the next paragraph, sentence or word. */
function startAtBoundary(text: string): string {
  const reach = Math.floor(text.length / 5)
  const paragraph = text.indexOf('\n')
  if (paragraph >= 0 && paragraph <= reach) return text.slice(paragraph + 1).trim()
  const sentence = text.search(/[.!?…。！？]["'”’»)]*\s/u)
  if (sentence >= 0 && sentence <= reach) {
    const after = text.slice(sentence).search(/\s/)
    return text.slice(sentence + after).trim()
  }
  const space = text.indexOf(' ')
  return (space >= 0 && space <= reach ? text.slice(space + 1) : text).trim()
}
