import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import type { MetadataCandidate, VisualMatch } from '@bookorbit/types'
import { identityOf, useBarcodeLookup } from './useBarcodeLookup'

type AnyFn = (...args: unknown[]) => unknown

const mocks = vi.hoisted(() => ({
  visualMatch: vi.fn<AnyFn>(),
  search: vi.fn<AnyFn>(),
  findIsbn: vi.fn<() => Promise<string | null>>(),
  drawPhoto: vi.fn<AnyFn>(),
}))

vi.mock('../api/cameraScanApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/cameraScanApi')>()),
  visualMatch: mocks.visualMatch,
}))
vi.mock('@/features/book/composables/useMetadataSearch', () => ({
  useMetadataSearch: () => ({ results: ref<MetadataCandidate[]>([]), isStreaming: ref(false), search: mocks.search }),
}))
vi.mock('../lib/barcode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/barcode')>()),
  findIsbn: mocks.findIsbn,
}))
vi.mock('../lib/photo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/photo')>()),
  drawPhoto: mocks.drawPhoto,
}))

function setup() {
  return effectScope().run(() => useBarcodeLookup())!
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.visualMatch.mockResolvedValue({ matches: [], author: null })
  mocks.drawPhoto.mockResolvedValue({})
})

describe('useBarcodeLookup', () => {
  it('refuses typed digits that are not an ISBN without asking the server', () => {
    const lookup = setup()
    expect(lookup.lookUpTyped('12345')).toBe(false)
    expect(lookup.lookUpTyped('9780306406158')).toBe(false)
    expect(mocks.visualMatch).not.toHaveBeenCalled()
  })

  it('converts a typed ISBN-10 and looks the ISBN-13 up', async () => {
    const lookup = setup()
    expect(lookup.lookUpTyped('0-306-40615-2')).toBe(true)
    await vi.waitFor(() => expect(lookup.phase.value).toBe('done'))
    expect(mocks.visualMatch).toHaveBeenCalledWith({ lines: [], isbn: '9780306406157' }, expect.any(AbortSignal))
  })

  it('names the book through the metadata providers only when the reader does not own it', async () => {
    const lookup = setup()
    await lookup.lookUp('9780306406157')
    expect(mocks.search).toHaveBeenCalledWith({ isbn: '9780306406157' })

    mocks.search.mockClear()
    const owned = { book: { id: 1 }, confidence: 1, matchedBy: 'isbn', highlightCount: 0 } as unknown as VisualMatch
    mocks.visualMatch.mockResolvedValue({ matches: [owned], author: null })
    await lookup.lookUp('9780306406157')
    expect(mocks.search).not.toHaveBeenCalled()
    expect(lookup.result.value?.matches).toEqual([owned])
  })

  it('says when a photo holds no book barcode', async () => {
    mocks.findIsbn.mockResolvedValue(null)
    const lookup = setup()
    await lookup.scanPhoto(new Blob(['photo']))
    expect(lookup.failure.value).toBe('noBarcode')
    expect(mocks.visualMatch).not.toHaveBeenCalled()
  })
})

describe('identityOf', () => {
  it('takes the first candidate with a title, preferring its display title', () => {
    const candidates = [
      { provider: 'a', providerId: '1' },
      { provider: 'b', providerId: '2', title: 'Dune', displayTitle: 'Dune (40th Anniversary)', authors: [' Frank Herbert '] },
    ] as unknown as MetadataCandidate[]
    expect(identityOf(candidates)).toEqual({ title: 'Dune (40th Anniversary)', author: 'Frank Herbert' })
    expect(identityOf([])).toBeNull()
  })
})
