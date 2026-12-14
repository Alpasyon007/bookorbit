import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { LOCATE_TEXT_MAX_LENGTH } from '@bookorbit/types'
import { usePageLocate, wordCount } from './usePageLocate'

type AnyFn = (...args: unknown[]) => unknown

const mocks = vi.hoisted(() => ({
  api: vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(),
  locateText: vi.fn<AnyFn>(),
  drawPhoto: vi.fn<AnyFn>(),
  encodeJpeg: vi.fn<AnyFn>(),
  recognizeText: vi.fn<() => Promise<string[] | null>>(),
}))

vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: mocks.api }))
vi.mock('../api/cameraScanApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/cameraScanApi')>()),
  locateText: mocks.locateText,
}))
vi.mock('../lib/photo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/photo')>()),
  drawPhoto: mocks.drawPhoto,
  encodeJpeg: mocks.encodeJpeg,
}))
vi.mock('../lib/textRecognition', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/textRecognition')>()),
  recognizeText: mocks.recognizeText,
}))

const DETAIL = {
  id: 5,
  title: 'Middlemarch',
  authors: [{ id: 1, name: 'George Eliot', sortName: null }],
  coverMedia: ['ebook'],
  coverVersion: 'c1',
  files: [
    { id: 70, format: 'pdf', role: 'primary' },
    { id: 71, format: 'epub', role: 'content' },
  ],
}

const MATCH = { chapterIndex: 3, cfi: 'epubcfi(/6/8!/4/2,/1:0,/1:40)', confidence: 0.82, excerpt: 'Miss Brooke had that kind of beauty' }

function setup() {
  return effectScope().run(() => usePageLocate())!
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn<() => string>(() => 'blob:page'), revokeObjectURL: vi.fn<() => void>() }))
  mocks.api.mockResolvedValue(Response.json(DETAIL))
  mocks.locateText.mockResolvedValue({ match: MATCH })
  mocks.drawPhoto.mockResolvedValue({})
  mocks.encodeJpeg.mockResolvedValue({ blob: new Blob(['x']), base64: 'UEFHRQ==' })
  mocks.recognizeText.mockResolvedValue(null)
})

describe('wordCount', () => {
  it('counts words across lines and extra spaces', () => {
    expect(wordCount('  Miss Brooke had\nthat   kind ')).toBe(5)
    expect(wordCount('')).toBe(0)
  })
})

describe('usePageLocate', () => {
  it('loads a linked book and picks its EPUB file', async () => {
    const page = setup()
    await page.loadBook(5)
    expect(mocks.api).toHaveBeenCalledWith('/api/v1/books/5', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(page.book.value).toMatchObject({ bookId: 5, fileId: 71, format: 'epub', title: 'Middlemarch', authors: ['George Eliot'] })
  })

  it('refuses a linked book without an EPUB', async () => {
    mocks.api.mockResolvedValue(Response.json({ ...DETAIL, files: [{ id: 70, format: 'pdf', role: 'primary' }] }))
    const page = setup()
    await page.loadBook(5)
    expect(page.book.value).toBeNull()
    expect(page.bookLoadFailure.value).toBe('notEpub')
  })

  it('fills the text from the photo when the device reads it', async () => {
    mocks.recognizeText.mockResolvedValue(['Miss Brooke had that kind of beauty', 'which seems to be thrown into relief'])
    const page = setup()
    await page.readPhoto(new Blob(['photo']))
    expect(page.text.value).toBe('Miss Brooke had that kind of beauty\nwhich seems to be thrown into relief')
    expect(page.enoughText.value).toBe(true)
  })

  it('leaves the text alone when the device cannot read it', async () => {
    const page = setup()
    page.text.value = 'typed by hand'
    await page.readPhoto(new Blob(['photo']))
    expect(page.text.value).toBe('typed by hand')
  })

  it('locates the trimmed text in the chosen file and builds the reader link', async () => {
    const page = setup()
    await page.loadBook(5)
    page.text.value = `  ${'word '.repeat(LOCATE_TEXT_MAX_LENGTH)}`
    await page.locate()
    const [fileId, request] = mocks.locateText.mock.calls[0]!
    expect(fileId).toBe(71)
    expect((request as { text: string }).text.length).toBe(LOCATE_TEXT_MAX_LENGTH)
    expect(page.match.value).toEqual(MATCH)
    expect(page.readerRoute.value).toEqual({ name: 'reader', params: { bookId: 5, fileId: 71 }, query: { format: 'epub', cfi: MATCH.cfi } })
  })

  it('reports no match without a reader link', async () => {
    mocks.locateText.mockResolvedValue({ match: null })
    const page = setup()
    await page.loadBook(5)
    page.text.value = 'a sentence that is nowhere in this book at all'
    await page.locate()
    expect(page.locatePhase.value).toBe('done')
    expect(page.match.value).toBeNull()
    expect(page.readerRoute.value).toBeNull()
  })

  it('does nothing without a book', async () => {
    const page = setup()
    page.text.value = 'some words'
    await page.locate()
    expect(mocks.locateText).not.toHaveBeenCalled()
  })
})
