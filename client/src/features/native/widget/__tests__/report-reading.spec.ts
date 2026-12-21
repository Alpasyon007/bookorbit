import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BookDetail, CurrentlyReadingBook, CurrentlyReadingWidgetData } from '@bookorbit/types'
import type { BookOrbitWidgetPlugin } from '../widget-plugin'
import {
  reportCurrentlyReading,
  reportHomeReading,
  reportReading,
  widgetBookFromCurrentlyReading,
  widgetBookFromReader,
  widgetKind,
  widgetReaderRoute,
} from '../report-reading'

const apiMock = vi.hoisted(() => vi.fn<(input: string, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))

function currentlyReading(overrides: Partial<CurrentlyReadingBook> = {}): CurrentlyReadingBook {
  return {
    bookId: 3,
    title: 'Dune',
    authors: ['Frank Herbert'],
    progress: 42.5,
    hasCover: true,
    fileId: 30,
    fileFormat: 'epub',
    readFileId: 30,
    readFileFormat: 'epub',
    readAlongFileId: null,
    hasAudio: false,
    ...overrides,
  }
}

function detail(overrides: Partial<BookDetail> = {}): BookDetail {
  return {
    title: 'Dune',
    authors: [{ id: 1, name: 'Frank Herbert', sortName: null }],
    files: [],
    coverSource: 'extracted',
    coverVersion: 'v 2',
    ...overrides,
  } as BookDetail
}

function installApp(plugin: Partial<BookOrbitWidgetPlugin> | undefined) {
  vi.stubEnv('MODE', 'app')
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = {
    isNativePlatform: () => true,
    Plugins: plugin ? { BookOrbitWidget: plugin } : {},
  }
}

function widgetAnswer(data: CurrentlyReadingWidgetData | null): Response {
  const result = { type: 'currently-reading', data, failed: data === null }
  return new Response(`data: ${JSON.stringify(result)}\n\n`, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

function widget() {
  return {
    update: vi.fn<BookOrbitWidgetPlugin['update']>().mockResolvedValue(undefined),
    clear: vi.fn<BookOrbitWidgetPlugin['clear']>().mockResolvedValue(undefined),
  }
}

afterEach(() => {
  vi.unstubAllEnvs()
  apiMock.mockReset()
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
})

describe('widget book mapping', () => {
  it('names the kind of each format', () => {
    expect(widgetKind('M4B')).toBe('audiobook')
    expect(widgetKind('pdf')).toBe('pdf')
    expect(widgetKind('cbz')).toBe('comic')
    expect(widgetKind('djvu')).toBe('comic')
    expect(widgetKind('epub')).toBe('ebook')
    expect(widgetKind(null)).toBe('ebook')
  })

  it('builds reader routes, or the book page without a file', () => {
    expect(widgetReaderRoute(2, 7, 'EPUB')).toBe('/read/2/7?format=epub')
    expect(widgetReaderRoute(2, null, 'epub')).toBe('/book/2')
    expect(widgetReaderRoute(2, 7, null)).toBe('/book/2')
  })

  it('opens an audio primary book in the audiobook view and offers Listen', () => {
    const book = widgetBookFromCurrentlyReading(currentlyReading({ fileId: 31, fileFormat: 'm4b', readFileId: 30, hasAudio: true }))

    expect(book).toEqual({
      bookId: 3,
      title: 'Dune',
      authors: ['Frank Herbert'],
      progress: 0.425,
      coverPath: '/api/v1/books/3/thumbnail',
      kind: 'audiobook',
      readRoute: '/read/3/31?format=m4b',
      listenBookId: 3,
    })
  })

  it('opens the best readable file otherwise, and the book page without one', () => {
    const readable = widgetBookFromCurrentlyReading(
      currentlyReading({ fileId: 40, fileFormat: 'pdf', readFileId: 41, readFileFormat: 'cbz', hasCover: false }),
    )
    expect(readable.kind).toBe('comic')
    expect(readable.readRoute).toBe('/read/3/41?format=cbz')
    expect(readable.coverPath).toBeNull()
    expect(readable.listenBookId).toBeNull()

    const fileless = widgetBookFromCurrentlyReading(currentlyReading({ fileId: null, fileFormat: null, readFileId: null, readFileFormat: null }))
    expect(fileless.kind).toBe('ebook')
    expect(fileless.readRoute).toBe('/book/3')
  })

  it('describes the open reader, with its progress once there is some', () => {
    const book = widgetBookFromReader({ bookId: 3, fileId: 30, fileFormat: 'epub', detail: detail(), percentage: 12 })
    expect(book).toEqual({
      bookId: 3,
      title: 'Dune',
      authors: ['Frank Herbert'],
      progress: 0.12,
      coverPath: '/api/v1/books/3/thumbnail?t=v%202',
      kind: 'ebook',
      readRoute: '/read/3/30?format=epub',
      listenBookId: null,
    })

    expect(widgetBookFromReader({ bookId: 3, fileId: 30, fileFormat: 'epub', detail: detail(), percentage: 0 }).progress).toBeNull()
    expect(widgetBookFromReader({ bookId: 3, fileId: 30, fileFormat: 'pdf', detail: detail(), percentage: null }).progress).toBeNull()
  })

  it('offers Listen for an audiobook and for a book with audio files', () => {
    const audiobook = widgetBookFromReader({ bookId: 4, fileId: 5, fileFormat: 'mp3', detail: detail({ coverSource: null }), percentage: null })
    expect(audiobook.kind).toBe('audiobook')
    expect(audiobook.listenBookId).toBe(4)
    expect(audiobook.coverPath).toBeNull()

    const files = [{ id: 6, format: 'm4b', role: 'content' }] as BookDetail['files']
    const readAlong = widgetBookFromReader({ bookId: 4, fileId: 7, fileFormat: 'epub', detail: detail({ files }), percentage: 50 })
    expect(readAlong.kind).toBe('ebook')
    expect(readAlong.listenBookId).toBe(4)
  })
})

describe('reporting to the widget', () => {
  it('does nothing in a browser', async () => {
    await reportReading(widgetBookFromCurrentlyReading(currentlyReading()))
    await reportCurrentlyReading({ books: [] })
    await reportHomeReading()
    expect(apiMock).not.toHaveBeenCalled()
  })

  it('does nothing in an app without the widget plugin', async () => {
    installApp(undefined)
    await reportHomeReading()
    expect(apiMock).not.toHaveBeenCalled()
  })

  it('sends a reader report and ignores a refusal', async () => {
    const plugin = widget()
    plugin.update.mockRejectedValue(new Error('INVALID'))
    installApp(plugin)

    await expect(reportReading(widgetBookFromCurrentlyReading(currentlyReading()))).resolves.toBeUndefined()
    expect(plugin.update).toHaveBeenCalledWith(expect.objectContaining({ bookId: 3, source: 'reader' }))
  })

  it('sends the first book in progress from Home, or clears the widget', async () => {
    const plugin = widget()
    installApp(plugin)

    await reportCurrentlyReading({ books: [currentlyReading({ bookId: 8 }), currentlyReading({ bookId: 9 })] })
    expect(plugin.update).toHaveBeenCalledTimes(1)
    expect(plugin.update).toHaveBeenCalledWith(expect.objectContaining({ bookId: 8, source: 'home' }))

    await reportCurrentlyReading({ books: [] })
    expect(plugin.clear).toHaveBeenCalledTimes(1)
  })

  it('asks the server on Home and passes its answer on', async () => {
    const plugin = widget()
    installApp(plugin)
    apiMock.mockResolvedValue(widgetAnswer({ books: [currentlyReading({ bookId: 12 })] }))

    await reportHomeReading()

    expect(apiMock).toHaveBeenCalledWith('/api/v1/dashboard/widgets/stream', expect.objectContaining({ body: '{"widgets":["currently-reading"]}' }))
    expect(plugin.update).toHaveBeenCalledWith(expect.objectContaining({ bookId: 12, source: 'home' }))
  })

  it('keeps the widget as it is when Home is offline or the request fails', async () => {
    const plugin = widget()
    installApp(plugin)

    apiMock.mockResolvedValueOnce(widgetAnswer(null))
    await reportHomeReading()
    apiMock.mockResolvedValueOnce(new Response('{"statusCode":503}', { status: 503 }))
    await reportHomeReading()
    apiMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await reportHomeReading()

    expect(plugin.update).not.toHaveBeenCalled()
    expect(plugin.clear).not.toHaveBeenCalled()
  })
})
