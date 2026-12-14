/**
 * The part of foliate's `relocate` event detail the guide reads. The reader's `RelocateDetail` fits
 * it as is; `range` is on the event at runtime even though that type leaves it out.
 */
export interface StoryGuideReaderLocation {
  section?: { current: number } | null
  index?: number | null
  /** What is on screen, inside the section's document. */
  range?: Range | null
}

/** Where the reader is, in the terms of a story guide anchor. */
export interface StoryGuideReaderPosition {
  /** Foliate's section index: the EPUB spine with `linear="no"` items, or a MOBI section. An anchor's `s`. */
  section: number
  /** UTF-16 offset of the end of what is on screen in the section's raw text; null when not known. */
  offset: number | null
  /** No text is left in the section after what is on screen. */
  atEnd: boolean
}

const NON_SPACE = /\S/

function insideScriptOrStyle(node: Text): boolean {
  return !!node.parentElement?.closest('script, style')
}

/**
 * Where a range ends in its section's raw text: every text node under the body outside `script`
 * and `style`, joined with nothing between, as the server reads a section for its anchors.
 */
export function sectionTextOffset(range: Range): { offset: number; atEnd: boolean } | null {
  const end = range.endContainer
  const doc = end.nodeType === Node.DOCUMENT_NODE ? (end as Document) : end.ownerDocument
  const root = doc?.body ?? doc?.documentElement
  if (!doc || !root) return null
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let offset = 0
  let passed = false
  try {
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (insideScriptOrStyle(node)) continue
      const value = node.nodeValue ?? ''
      if (passed) {
        if (NON_SPACE.test(value)) return { offset, atEnd: false }
        continue
      }
      if (node === end) {
        const cut = Math.min(range.endOffset, value.length)
        offset += cut
        passed = true
        if (NON_SPACE.test(value.slice(cut))) return { offset, atEnd: false }
        continue
      }
      if (range.comparePoint(node, 0) > 0) {
        passed = true
        if (NON_SPACE.test(value)) return { offset, atEnd: false }
        continue
      }
      offset += value.length
    }
  } catch {
    return null
  }
  return { offset, atEnd: true }
}

/** The reader's position for spoiler limits, or null before the reader has placed a page. */
export function storyGuidePositionOf(location: StoryGuideReaderLocation | null | undefined): StoryGuideReaderPosition | null {
  if (!location) return null
  const section = location.section?.current ?? location.index
  if (typeof section !== 'number' || !Number.isInteger(section) || section < 0) return null
  const measured = location.range ? sectionTextOffset(location.range) : null
  return { section, offset: measured?.offset ?? null, atEnd: measured?.atEnd ?? false }
}
