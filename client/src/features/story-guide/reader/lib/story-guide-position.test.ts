import { describe, expect, it } from 'vitest'

import { sectionTextOffset, storyGuidePositionOf } from './story-guide-position'

function section(html: string): Document {
  return new DOMParser().parseFromString(`<html><head><style>p{}</style></head><body>${html}</body></html>`, 'text/html')
}

function rangeEndingAt(doc: Document, node: Node, offset: number): Range {
  const range = doc.createRange()
  range.setStart(doc.body, 0)
  range.setEnd(node, offset)
  return range
}

describe('sectionTextOffset', () => {
  it('counts the body text before the end of the range, leaving out scripts and styles', () => {
    const doc = section('<p>Hello <b>there</b></p><script>var skipped = 1</script><style>.x{}</style><p>General Kenobi</p>')
    const second = doc.querySelectorAll('p')[1]!.firstChild!
    expect(sectionTextOffset(rangeEndingAt(doc, second, 7))).toEqual({ offset: 'Hello there'.length + 7, atEnd: false })
  })

  it('reads an end between elements', () => {
    const doc = section('<p>One</p><p>Two</p><p>Three</p>')
    expect(sectionTextOffset(rangeEndingAt(doc, doc.body, 2))).toEqual({ offset: 6, atEnd: false })
  })

  it('is at the end when only white space is left', () => {
    const doc = section('<p>One</p>\n  <p>Two</p>\n')
    const two = doc.querySelectorAll('p')[1]!.firstChild!
    expect(sectionTextOffset(rangeEndingAt(doc, two, 3))).toEqual({ offset: 'One\n  Two'.length, atEnd: true })
  })
})

describe('storyGuidePositionOf', () => {
  it('reads the section from a relocate detail, with the offset of its range', () => {
    const doc = section('<p>Some words here</p>')
    const range = rangeEndingAt(doc, doc.querySelector('p')!.firstChild!, 4)
    expect(storyGuidePositionOf({ section: { current: 5 }, range })).toEqual({ section: 5, offset: 4, atEnd: false })
  })

  it('falls back to the index and to no offset', () => {
    expect(storyGuidePositionOf({ index: 2 })).toEqual({ section: 2, offset: null, atEnd: false })
  })

  it('has no position without a section', () => {
    expect(storyGuidePositionOf(null)).toBeNull()
    expect(storyGuidePositionOf({ section: null })).toBeNull()
    expect(storyGuidePositionOf({ index: -1 })).toBeNull()
  })
})
