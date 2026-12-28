import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAudioBookmarks } from '../useAudioBookmarks'

const apiMock = vi.hoisted(() => vi.fn<(url: string, init?: RequestInit) => Promise<unknown>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))

const offline = vi.hoisted(() => ({
  queueMarkCreate: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  queueMarkDelete: vi.fn<(...args: unknown[]) => Promise<boolean>>(),
  offlineMarkList: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  readCachedJson: vi.fn<(url: string) => Promise<unknown>>(),
}))
vi.mock('@/features/offline/lib/offline-marks', () => ({
  queueMarkCreate: offline.queueMarkCreate,
  queueMarkDelete: offline.queueMarkDelete,
  offlineMarkList: offline.offlineMarkList,
}))
vi.mock('@/features/offline/lib/offline-cache', () => ({ readCachedJson: offline.readCachedJson }))

const BOOK_ID = 7
const FILE_ID = 70

function bookmark(id: string, positionMs: number) {
  return {
    id,
    bookId: BOOK_ID,
    positionMs,
    chapterId: null,
    title: `At ${positionMs}`,
    note: null,
    createdAt: '2026-09-30T12:00:00.000Z',
    updatedAt: '2026-09-30T12:00:00.000Z',
  }
}

describe('useAudioBookmarks', () => {
  beforeEach(() => {
    offline.queueMarkCreate.mockReset()
    offline.queueMarkDelete.mockReset().mockResolvedValue(true)
    offline.offlineMarkList.mockReset().mockResolvedValue(null)
    offline.readCachedJson.mockReset().mockResolvedValue(null)
  })

  afterEach(() => {
    apiMock.mockReset()
    vi.unstubAllGlobals()
  })

  it('creates a bookmark when randomUUID is unavailable on an insecure origin', async () => {
    const getRandomValues = vi.fn<(bytes: Uint8Array) => Uint8Array>((bytes) => {
      bytes.fill(0)
      return bytes
    })
    vi.stubGlobal('crypto', { getRandomValues })
    apiMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          id: '00000000-0000-4000-8000-000000000000',
          bookId: 7,
          positionMs: 12_500,
          chapterId: null,
          title: 'Chapter 1',
          note: null,
          createdAt: '2026-09-30T12:00:00.000Z',
          updatedAt: '2026-09-30T12:00:00.000Z',
        }),
    })
    const audioBookmarks = useAudioBookmarks(BOOK_ID, FILE_ID)

    await expect(audioBookmarks.add(12.5, 'Chapter 1')).resolves.toMatchObject({ positionMs: 12_500 })

    const [, init] = apiMock.mock.calls[0]!
    expect(JSON.parse(init!.body as string)).toMatchObject({
      clientId: '00000000-0000-4000-8000-000000000000',
      positionMs: 12_500,
    })
    expect(getRandomValues).toHaveBeenCalledOnce()
  })

  it('queues a bookmark made offline against the file and shows it at once', async () => {
    apiMock.mockRejectedValue(new TypeError('Failed to fetch'))
    offline.queueMarkCreate.mockImplementation(async (...args: unknown[]) => ({ ...(args[4] as object), id: -5 }))
    const audioBookmarks = useAudioBookmarks(BOOK_ID, FILE_ID)

    await expect(audioBookmarks.add(12.5, 'Chapter 1', 'ch1')).resolves.toMatchObject({ id: '-5', positionMs: 12_500 })

    expect(offline.queueMarkCreate).toHaveBeenCalledWith(
      'audio-bookmark',
      BOOK_ID,
      FILE_ID,
      expect.objectContaining({ clientId: expect.any(String), positionMs: 12_500, title: 'Chapter 1', chapterId: 'ch1' }),
      expect.objectContaining({ positionMs: 12_500, chapterId: 'ch1', title: 'Chapter 1' }),
    )
    expect(audioBookmarks.bookmarks.value.map((b) => b.id)).toEqual(['-5'])
  })

  it('cancels a bookmark still waiting to be sent without asking the server', async () => {
    const audioBookmarks = useAudioBookmarks(BOOK_ID, FILE_ID)
    audioBookmarks.bookmarks.value = [bookmark('-5', 1_000)]

    await audioBookmarks.remove('-5')

    expect(offline.queueMarkDelete).toHaveBeenCalledWith('audio-bookmark', BOOK_ID, FILE_ID, -5)
    expect(apiMock).not.toHaveBeenCalled()
    expect(audioBookmarks.bookmarks.value).toEqual([])
  })

  it('lists the saved copy and the queued bookmarks when the server cannot be reached', async () => {
    apiMock.mockRejectedValue(new TypeError('Failed to fetch'))
    offline.readCachedJson.mockResolvedValue([bookmark('server-1', 5_000)])
    offline.offlineMarkList.mockResolvedValue([{ ...bookmark('', 1_000), id: -3 }])
    const audioBookmarks = useAudioBookmarks(BOOK_ID, FILE_ID)

    await audioBookmarks.load()

    expect(offline.readCachedJson).toHaveBeenCalledWith(`/api/v1/audiobooks/${BOOK_ID}/bookmarks`)
    expect(audioBookmarks.bookmarks.value.map((b) => b.id)).toEqual(['-3', 'server-1'])
  })
})
