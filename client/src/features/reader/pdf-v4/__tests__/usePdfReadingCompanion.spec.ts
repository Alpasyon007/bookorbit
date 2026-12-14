import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReadingCompanionTextSource } from '@/features/reading-companion/lib/text-source'

type Position = { page: { objectNumber: number }; index: number }

const mocks = vi.hoisted(() => ({
  canCopy: vi.fn<() => boolean>(),
  readTextInRange: vi.fn<(range: { start: Position; end: Position }) => Promise<string>>(),
  source: null as ReadingCompanionTextSource | null,
}))

const pages = ref([0, 1, 2].map((index) => ({ index, ref: { objectNumber: 10 + index }, label: String(index + 1) })))

vi.mock('@embedpdf/vue/runtime', () => ({ usePageList: () => pages }))
vi.mock('@embedpdf/vue/selection', () => ({
  useSelection: () => ({ canCopy: mocks.canCopy, readTextInRange: mocks.readTextInRange }),
}))
vi.mock('@/features/reading-companion/composables/useReadingCompanion', () => ({
  useReadingCompanion: (options: { source: ReadingCompanionTextSource }) => {
    mocks.source = options.source
    return {}
  },
}))

const { usePdfReadingCompanion } = await import('../composables/usePdfReadingCompanion')

function setup(ready = true) {
  const currentPageIndex = ref(1)
  usePdfReadingCompanion({
    fileId: 5,
    currentPageIndex,
    pageCount: ref(3),
    documentReady: () => ready,
    bookLanguage: () => null,
  })
  return { source: mocks.source!, currentPageIndex }
}

describe('usePdfReadingCompanion', () => {
  beforeEach(() => {
    mocks.canCopy.mockReset().mockReturnValue(true)
    mocks.readTextInRange.mockReset().mockImplementation(async ({ start }) => `page ${start.page.objectNumber - 10 + 1}`)
  })

  it('reads whole pages up to the one on screen from the text layer', async () => {
    const { source, currentPageIndex } = setup()

    expect(source.position()).toMatchObject({ index: 1 })
    await expect(source.textSoFar()).resolves.toEqual(['page 1', 'page 2'])
    expect(mocks.readTextInRange).toHaveBeenCalledWith({
      start: { page: { objectNumber: 10 }, index: 0 },
      end: { page: { objectNumber: 11 }, index: 0 },
    })

    currentPageIndex.value = 2
    await source.textSoFar()
    expect(mocks.readTextInRange).toHaveBeenCalledWith({
      start: { page: { objectNumber: 12 }, index: 0 },
      end: { page: { objectNumber: 12 }, index: Number.MAX_SAFE_INTEGER },
    })
    expect(source.bookLanguage()).toBe('en')
  })

  it('has no position before the document is ready', () => {
    expect(setup(false).source.position()).toBeNull()
  })

  it('sends no text from a PDF that forbids copying', async () => {
    mocks.canCopy.mockReturnValue(false)

    await expect(setup().source.textSoFar()).resolves.toEqual([])
    expect(mocks.readTextInRange).not.toHaveBeenCalled()
  })
})
