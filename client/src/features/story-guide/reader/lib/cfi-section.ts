/**
 * The spine index a saved EPUB CFI points into: `epubcfi(/6/14!/...)` is the seventh spine item.
 * Foliate numbers sections the same way, so this is the section a story guide anchor uses.
 */
export function sectionIndexFromCfi(cfi: string | null | undefined): number | null {
  const match = /^epubcfi\(\/6\/(\d+)/.exec(cfi ?? '')
  if (!match) return null
  const step = Number(match[1])
  return step >= 2 && step % 2 === 0 ? step / 2 - 1 : null
}
