import { describe, expect, it } from 'vitest'
import type { BookCard } from '@bookorbit/types'
import { locatableFile, pageBookFromCard } from './pageBook'

describe('locatableFile', () => {
  it('prefers the primary EPUB over another content EPUB', () => {
    expect(
      locatableFile([
        { id: 1, format: 'epub', role: 'content' },
        { id: 2, format: 'epub', role: 'primary' },
      ]),
    ).toEqual({ id: 2, format: 'epub' })
  })

  it('falls back to a KEPUB when the primary file is not one the locator reads', () => {
    expect(
      locatableFile([
        { id: 1, format: 'pdf', role: 'primary' },
        { id: 3, format: 'KEPUB', role: 'content' },
      ]),
    ).toEqual({ id: 3, format: 'KEPUB' })
  })

  it('ignores sidecar files and books without an EPUB', () => {
    expect(locatableFile([{ id: 4, format: 'epub', role: 'sidecar' }])).toBeNull()
    expect(locatableFile([{ id: 5, format: 'm4b', role: 'primary' }])).toBeNull()
  })
})

describe('pageBookFromCard', () => {
  it('carries the book and its EPUB file', () => {
    const card = {
      id: 9,
      title: 'Dune',
      authors: ['Frank Herbert'],
      hasCover: true,
      coverVersion: 'v1',
      files: [{ id: 30, format: 'epub', role: 'primary', sizeBytes: 1 }],
    } as unknown as BookCard
    expect(pageBookFromCard(card)).toEqual({
      bookId: 9,
      fileId: 30,
      format: 'epub',
      title: 'Dune',
      authors: ['Frank Herbert'],
      hasCover: true,
      coverVersion: 'v1',
    })
  })
})
