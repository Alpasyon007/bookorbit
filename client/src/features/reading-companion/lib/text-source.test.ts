import { describe, expect, it, vi } from 'vitest'

import { createEpubTextSource } from './epub-text-source'
import { createPagedTextSource } from './text-source'

function docOf(body: string): Document {
  return new DOMParser().parseFromString(`<!DOCTYPE html><html><head><title>t</title></head><body>${body}</body></html>`, 'text/html')
}

/** A Foliate view on section 3, with the page on screen ending after "Anna meets Bob." */
function fakeView() {
  const live = docOf('<h1>Two</h1><p>Anna meets Bob.</p><p>SPOILER Bob leaves forever.</p>')
  const shownText = live.querySelector('p')!.firstChild!
  const range = live.createRange()
  range.setStart(live.body, 0)
  range.setEnd(shownText, shownText.textContent!.length)
  const createDocument = vi.fn<(body: string) => Promise<Document>>(async (body) => docOf(body))
  const sections = [
    { createDocument: () => createDocument('<p>Cover page</p>') },
    { createDocument: () => createDocument('<h1>One</h1><p>Anna arrives in town.</p>') },
    { createDocument: () => createDocument('<p>Chapter one goes on.</p><rt>reading</rt>') },
    { createDocument: () => createDocument('<h1>Two</h1><p>Anna meets Bob.</p><p>SPOILER Bob leaves forever.</p>') },
    { linear: 'no', createDocument: () => createDocument('<p>Endnotes</p>') },
  ]
  const view = {
    book: {
      sections,
      toc: [
        { label: 'One', href: 'one.xhtml' },
        { label: 'Two', href: 'two.xhtml', subitems: [{ label: 'Two, part B', href: 'two.xhtml#b' }] },
      ],
    },
    renderer: { getContents: () => [{ index: 3, doc: live }] },
    lastLocation: { range, fraction: 0.6, tocItem: { label: 'Two' } },
    resolveNavigation: (href: string) => ({ index: href.startsWith('one') ? 1 : 3 }),
  }
  return { view, createDocument }
}

describe('createEpubTextSource', () => {
  it('reports the section and chapter on screen', () => {
    const { view } = fakeView()
    const source = createEpubTextSource(
      () => view,
      () => 'en',
    )
    expect(source.position()).toEqual({ index: 3, chapterLabel: 'Two', fraction: 0.6 })
    expect(source.bookLanguage()).toBe('en')
  })

  it('reads every section before the page and cuts the one on screen at its end', async () => {
    const { view } = fakeView()
    const text = (
      await createEpubTextSource(
        () => view,
        () => 'en',
      ).textSoFar()
    ).join('\n')
    expect(text).toContain('Cover page')
    expect(text).toContain('Anna arrives in town.')
    expect(text).toContain('Anna meets Bob.')
    expect(text).not.toContain('SPOILER')
    expect(text).not.toContain('reading')
  })

  it('groups sections into chapters from the table of contents, finished ones only', async () => {
    const { view } = fakeView()
    const source = createEpubTextSource(
      () => view,
      () => 'en',
    )
    expect(await source.finishedChapters()).toEqual([
      { key: 's0', label: null, ordinal: 1 },
      { key: 's1', label: 'One', ordinal: 2 },
    ])
    expect(await source.chapterText('s1')).toBe('One\nAnna arrives in town.\nChapter one goes on.')
    expect(await source.chapterText('s3')).toBe('')
  })

  it('gives the chapter on screen only up to the page', async () => {
    const { view } = fakeView()
    const source = createEpubTextSource(
      () => view,
      () => 'en',
    )
    expect(await source.chapterSoFar()).toBe('Two\nAnna meets Bob.')
    expect(await source.recentText(5)).toBe('Two\nAnna meets Bob.')
    expect(await source.recentText(30)).toBe('Chapter one goes on.\nTwo\nAnna meets Bob.')
  })

  it('parses each section once', async () => {
    const { view, createDocument } = fakeView()
    const source = createEpubTextSource(
      () => view,
      () => 'en',
    )
    await source.textSoFar()
    await source.textSoFar()
    expect(createDocument).toHaveBeenCalledTimes(3)
  })

  it('reads nothing before the book shows a page', async () => {
    const source = createEpubTextSource(
      () => null,
      () => 'en',
    )
    expect(source.position()).toBeNull()
    expect(await source.textSoFar()).toEqual([])
    expect(await source.finishedChapters()).toEqual([])
  })
})

describe('createPagedTextSource', () => {
  function paged(currentPage: number | null) {
    const pageText = vi.fn<(index: number) => Promise<string>>(async (index) => (index === 3 ? '' : `Page ${index} text.`))
    const source = createPagedTextSource({
      pageCount: () => 40,
      currentPage: () => currentPage,
      pageText,
      bookLanguage: () => 'de',
      pagesPerChapter: 5,
      maxPagesRead: 6,
      chapterLabel: (first, last) => `Pages ${first + 1}-${last + 1}`,
    })
    return { source, pageText }
  }

  it('reads up to the page on screen, newest pages first when bounded', async () => {
    const { source } = paged(12)
    expect(await source.textSoFar()).toEqual(['Page 7 text.', 'Page 8 text.', 'Page 9 text.', 'Page 10 text.', 'Page 11 text.', 'Page 12 text.'])
    expect(await source.chapterSoFar()).toBe('Page 10 text.\nPage 11 text.\nPage 12 text.')
    expect(await source.recentText(20)).toBe('Page 11 text.\nPage 12 text.')
    expect(source.position()).toEqual({ index: 12, chapterLabel: 'Pages 11-15', fraction: 13 / 40 })
  })

  it('offers finished page groups only and skips empty pages', async () => {
    const { source } = paged(12)
    expect(await source.finishedChapters()).toEqual([
      { key: 'p0', label: 'Pages 1-5', ordinal: 1 },
      { key: 'p5', label: 'Pages 6-10', ordinal: 2 },
    ])
    expect(await source.chapterText('p0')).toBe('Page 0 text.\nPage 1 text.\nPage 2 text.\nPage 4 text.')
    expect(await source.chapterText('p10')).toBe('')
  })

  it('fetches each page once', async () => {
    const { source, pageText } = paged(4)
    await source.textSoFar()
    await source.chapterSoFar()
    expect(pageText).toHaveBeenCalledTimes(5)
  })
})
