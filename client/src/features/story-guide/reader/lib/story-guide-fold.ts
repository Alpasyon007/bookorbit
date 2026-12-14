/**
 * A name's key as the server folds it for a fix target: case, diacritics, width, curly apostrophes
 * and a possessive ending never matter, punctuation goes, and words are joined by hyphens.
 */
export function foldStoryGuideName(name: string): string {
  const words = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’ʼ]/g, "'")
    .split(/\s+/)
    .map((word) => word.replace(/'s$|'$/u, '').replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean)
  return words.join('-') || 'entry'
}

/** Text as search compares it: no diacritics, lower case, single spaces. */
export function foldSearchText(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}
