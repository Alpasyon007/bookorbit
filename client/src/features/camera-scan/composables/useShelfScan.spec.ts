import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import type { VisionScanBook, VisualMatch } from '@bookorbit/types'
import { useShelfScan } from './useShelfScan'

type AnyFn = (...args: unknown[]) => unknown

const mocks = vi.hoisted(() => ({ drawPhoto: vi.fn<AnyFn>(), encodeJpeg: vi.fn<AnyFn>(), visionScan: vi.fn<AnyFn>() }))

vi.mock('../lib/photo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/photo')>()),
  drawPhoto: mocks.drawPhoto,
  encodeJpeg: mocks.encodeJpeg,
}))
vi.mock('../api/cameraScanApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/cameraScanApi')>()),
  visionScan: mocks.visionScan,
}))

function book(id: string, title: string, matches: VisualMatch[] = []): VisionScanBook {
  return { id, title, author: null, box: null, matches }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn<() => string>(() => 'blob:shelf'), revokeObjectURL: vi.fn<() => void>() }))
  mocks.drawPhoto.mockResolvedValue({})
  mocks.encodeJpeg.mockResolvedValue({ blob: new Blob(['x']), base64: 'U0hFTEY=' })
})

describe('useShelfScan', () => {
  it('sends the photo as a shelf scan and splits owned from missing in reading order', async () => {
    const owned = { book: { id: 1 }, confidence: 0.8, matchedBy: 'text', highlightCount: 2 } as unknown as VisualMatch
    mocks.visionScan.mockResolvedValue({ kind: 'shelf', books: [book('0', 'Owned', [owned]), book('1', 'Missing A'), book('2', 'Missing B')] })
    const shelf = effectScope().run(() => useShelfScan())!
    await shelf.scan(new Blob(['photo']))

    expect(mocks.visionScan).toHaveBeenCalledWith({ kind: 'shelf', image: 'U0hFTEY=' }, expect.any(AbortSignal))
    expect(shelf.owned.value.map((entry) => entry.title)).toEqual(['Owned'])
    expect(shelf.missing.value.map((entry) => entry.title)).toEqual(['Missing A', 'Missing B'])
    expect(shelf.previewUrl.value).toBe('blob:shelf')
  })

  it('clears the photo and the books on reset', async () => {
    mocks.visionScan.mockResolvedValue({ kind: 'shelf', books: [book('0', 'A')] })
    const shelf = effectScope().run(() => useShelfScan())!
    await shelf.scan(new Blob(['photo']))
    shelf.reset()
    expect(shelf.books.value).toEqual([])
    expect(shelf.previewUrl.value).toBeNull()
    expect(shelf.phase.value).toBe('idle')
  })
})
