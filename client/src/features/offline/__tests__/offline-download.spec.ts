import { describe, expect, it, vi } from 'vitest'
import { offlineKindOf, planDownload } from '../lib/offline-download'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function book(files: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}) {
  return {
    id: 5,
    title: 'Dune',
    authors: [{ id: 1, name: 'Frank Herbert', sortName: null }],
    seriesName: 'Dune',
    coverSource: 'extracted',
    coverVersion: 'v1',
    files,
    ...extra,
  }
}

function router(routes: Record<string, () => Response>) {
  return vi.fn<(path: string, init?: RequestInit) => Promise<Response>>(async (url: string) => {
    const route = routes[url]
    if (!route) throw new Error(`unexpected ${url}`)
    return route()
  })
}

describe('offlineKindOf', () => {
  it('maps formats to the reader that opens them', () => {
    expect(offlineKindOf('EPUB')).toBe('ebook')
    expect(offlineKindOf('azw3')).toBe('ebook')
    expect(offlineKindOf('pdf')).toBe('pdf')
    expect(offlineKindOf('cbr')).toBe('comic')
    expect(offlineKindOf('djvu')).toBe('comic')
    expect(offlineKindOf('m4b')).toBe('audiobook')
    expect(offlineKindOf('txt')).toBeNull()
    expect(offlineKindOf(null)).toBeNull()
  })
})

describe('planDownload', () => {
  it('plans an EPUB with the info the streaming reader needs, its saved position and its cover', async () => {
    const send = router({
      '/api/v1/books/5': () => json(book([{ id: 9, format: 'epub', sizeBytes: 1000, filename: 'dune.epub', mediaOverlay: { available: true } }])),
    })

    const plan = await planDownload(send, 5, 9)

    expect(plan).toMatchObject({ bookId: 5, fileId: 9, format: 'epub', kind: 'ebook', title: 'Dune', authors: ['Frank Herbert'], bytesTotal: 1000 })
    expect(plan.items.map((item) => item.url)).toEqual([
      '/api/v1/books/5',
      '/api/v1/books/5/cover?size=display&t=v1',
      '/api/v1/reading-progress?fileId=9',
      '/api/v1/epub/5/info?fileId=9',
      '/api/v1/epub/5/media-overlay?fileId=9',
      '/api/v1/books/files/9/serve',
    ])
    expect(plan.items[0]!.prefetched).toContain('"Dune"')
  })

  it('plans every page of a comic as the reader asks for it', async () => {
    const send = router({
      '/api/v1/books/5': () => json(book([{ id: 9, format: 'djvu', sizeBytes: 50 }], { coverSource: null })),
      '/api/v1/djvu/files/9/pages': () => json({ pageCount: 2 }),
    })

    const plan = await planDownload(send, 5, 9)

    expect(plan).toMatchObject({ kind: 'comic', pageSource: 'djvu', pageCount: 2, bytesTotal: null, coverUrl: null })
    expect(plan.items.map((item) => item.url)).toEqual([
      '/api/v1/books/5',
      '/api/v1/reading-progress?fileId=9',
      '/api/v1/djvu/files/9/pages',
      '/api/v1/djvu/files/9/pages/0?size=2560',
      '/api/v1/djvu/files/9/pages/1?size=2560',
    ])
  })

  it('plans an audiobook from its manifest, opened from its first track', async () => {
    const send = router({
      '/api/v1/books/5': () =>
        json(
          book([
            { id: 21, format: 'mp3', sizeBytes: 10 },
            { id: 20, format: 'mp3', sizeBytes: 20 },
          ]),
        ),
      '/api/v1/audiobooks/5/manifest': () =>
        json({
          assets: [
            { assetId: 'aud_b', fileId: 21, sequence: 1, format: 'MP3', sizeBytes: 10 },
            { assetId: 'aud_a', fileId: 20, sequence: 0, format: 'MP3', sizeBytes: 20 },
          ],
        }),
    })

    const plan = await planDownload(send, 5, 21)

    expect(plan).toMatchObject({ kind: 'audiobook', fileId: 20, format: 'mp3', bytesTotal: 30 })
    expect(plan.items.map((item) => item.url).slice(2)).toEqual([
      '/api/v1/audiobooks/5/manifest',
      '/api/v1/audiobooks/5/playback-state',
      '/api/v1/audiobooks/5/bookmarks',
      '/api/v1/audiobooks/5/assets/aud_a/content',
      '/api/v1/audiobooks/5/assets/aud_b/content',
    ])
  })

  it('refuses a file that cannot be read offline', async () => {
    const send = router({ '/api/v1/books/5': () => json(book([{ id: 9, format: 'txt', sizeBytes: 1 }])) })

    await expect(planDownload(send, 5, 9)).rejects.toMatchObject({ reason: 'unsupported' })
  })
})
