import { describe, expect, it } from 'vitest'
import { READING_HELP_MAX_PASSAGE_LENGTH, READING_HELP_MAX_PASSAGES, READING_HELP_MAX_TOTAL_LENGTH } from '@bookorbit/types'

import { chapterPassages, cleanTerm, normalizeText, notePieces, passageCharBudget, stopPassage, termPassages } from './passages'

function filler(count: number, word = 'The rain kept falling on the quiet town.'): string[] {
  return Array.from({ length: count }, (_, index) => `${word} Line ${index}.`)
}

describe('passageCharBudget', () => {
  it('turns tokens into characters within the server limit', () => {
    expect(passageCharBudget(8_000, 'en')).toBe(32_000)
    expect(passageCharBudget(8_000, 'ja')).toBe(12_000)
    expect(passageCharBudget(1_000_000, 'en')).toBe(READING_HELP_MAX_TOTAL_LENGTH)
  })
})

describe('normalizeText', () => {
  it('keeps one paragraph per line and collapses spaces', () => {
    expect(normalizeText('  One  two \n\n\n three\t four  ')).toBe('One two\nthree four')
  })
})

describe('stopPassage', () => {
  it('returns short text whole and null for nothing read', () => {
    expect(stopPassage('She closed the door.', 1_000)).toBe('She closed the door.')
    expect(stopPassage('   ', 1_000)).toBeNull()
  })

  it('keeps the end of long text and starts at a boundary', () => {
    const text = filler(400).join('\n')
    const passage = stopPassage(text, 2_000)!
    expect(passage.length).toBeLessThanOrEqual(2_000)
    expect(text.endsWith(passage)).toBe(true)
    expect(passage.startsWith('The rain')).toBe(true)
  })

  it('never exceeds one passage of the contract', () => {
    expect(stopPassage(filler(2_000).join('\n'), 50_000)!.length).toBeLessThanOrEqual(READING_HELP_MAX_PASSAGE_LENGTH)
  })
})

describe('notePieces', () => {
  it('splits between paragraphs within the limit', () => {
    const pieces = notePieces(filler(100).join('\n'), 1_000, 10)
    expect(pieces.length).toBeGreaterThan(1)
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(1_000)
  })

  it('keeps a bounded number of pieces including the first and the last', () => {
    const paragraphs = filler(500)
    const pieces = notePieces(paragraphs.join('\n'), 1_000, 3)
    expect(pieces).toHaveLength(3)
    expect(pieces[0]).toContain('Line 0.')
    expect(pieces[2]).toContain('Line 499.')
  })

  it('cuts a paragraph longer than the limit', () => {
    const pieces = notePieces('word '.repeat(1_000), 300, 100)
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(300)
  })
})

describe('termPassages', () => {
  it('finds mentions in reading order, with the text just before them', () => {
    const passages = termPassages(['Anna met Bob.\nThe annals were old.', 'Later, Anna left.'], 'Anna', { budget: 10_000 })
    expect(passages).toEqual(['Anna met Bob.\nThe annals were old.\nLater, Anna left.'])
  })

  it('matches whole words only', () => {
    expect(termPassages(['The annals were old.', 'Annabel sang.'], 'Anna', { budget: 10_000 })).toEqual([])
  })

  it('returns nothing when the term has not appeared', () => {
    expect(termPassages(['Nobody here.'], 'Gandalf', { budget: 10_000 })).toEqual([])
  })

  it('falls back to the longest word of a phrase that barely matches', () => {
    const passages = termPassages(['Mister Weasley smiled.', 'Weasley ran off.'], 'Arthur Weasley', { budget: 10_000 })
    expect(passages.join('\n')).toContain('Weasley ran off.')
  })

  it('keeps the first mention and the latest ones within the passage count and budget', () => {
    const stretches = [Array.from({ length: 200 }, (_, index) => `Mira walked on, step ${index}.`).join('\n')]
    const passages = termPassages(stretches, 'Mira', { budget: 2_000 })
    const all = passages.join('\n')
    expect(passages.length).toBeLessThanOrEqual(READING_HELP_MAX_PASSAGES)
    expect(all.length).toBeLessThanOrEqual(2_000 + passages.length)
    expect(all).toContain('step 0.')
    expect(all).toContain('step 199.')
  })
})

describe('chapterPassages', () => {
  it('reads only the chapter text it is given', () => {
    expect(chapterPassages('Tom waved.\nRain.', 'Tom', { budget: 5_000 })).toEqual(['Tom waved.'])
    expect(chapterPassages('Rain.', 'Tom', { budget: 5_000 })).toEqual([])
  })
})

describe('cleanTerm', () => {
  it('trims, collapses and caps the term', () => {
    expect(cleanTerm('  Mr.   Darcy \n', 120)).toBe('Mr. Darcy')
    expect(cleanTerm('   ', 120)).toBeNull()
    expect(cleanTerm('alpha beta gamma delta', 12)).toBe('alpha beta')
  })
})
