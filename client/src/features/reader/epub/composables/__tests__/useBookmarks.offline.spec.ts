import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ api: vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>() }))

import { api } from '@/lib/api'
import { createMemoryCache, setOfflineCacheForTests } from '@/features/offline/lib/offline-cache'
import { createMemoryBackend, setOfflineBackendForTests } from '@/features/offline/lib/offline-db'
import { listQueuedOps, marksSnapshotKey, writeSnapshot } from '@/features/offline/lib/offline-queue'
import { rememberOfflineUser } from '@/features/offline/lib/offline-user'
import { useBookmarks } from '../useBookmarks'

const USER = 7
const apiMock = vi.mocked(api)

function offline() {
  apiMock.mockRejectedValue(Object.assign(new Error('offline'), { name: 'NetworkError' }))
}

describe('useBookmarks offline', () => {
  beforeEach(() => {
    apiMock.mockReset()
    setOfflineBackendForTests(createMemoryBackend())
    setOfflineCacheForTests(createMemoryCache())
    rememberOfflineUser(USER)
  })

  afterEach(() => {
    setOfflineCacheForTests(undefined)
    rememberOfflineUser(null)
  })

  it('shows the bookmarks saved with the download when the server cannot be reached', async () => {
    await writeSnapshot(marksSnapshotKey(USER, 'bookmark', 3, 4), [{ id: 1, bookId: 3, cfi: 'a', title: 'One', createdAt: 'x' }])
    offline()
    const store = useBookmarks()

    await store.load(3, 4)

    expect(store.loadError.value).toBeNull()
    expect(store.bookmarks.value.map((bookmark) => bookmark.title)).toEqual(['One'])
  })

  it('queues a bookmark added offline and keeps showing it after a reload', async () => {
    offline()
    const store = useBookmarks()
    await store.load(3, 4)

    expect(await store.toggle(3, 'epubcfi(/6/2)', 'Chapter', 4)).toBe(true)
    const [added] = store.bookmarks.value
    expect(added).toMatchObject({ cfi: 'epubcfi(/6/2)', title: 'Chapter' })
    expect(added!.id).toBeLessThan(0)

    const reopened = useBookmarks()
    await reopened.load(3, 4)
    expect(reopened.bookmarks.value.map((bookmark) => bookmark.cfi)).toEqual(['epubcfi(/6/2)'])
    expect((await listQueuedOps(USER)).map((entry) => entry.op.type)).toEqual(['mark-create'])
  })

  it('cancels a bookmark made offline when it is removed before it was sent', async () => {
    offline()
    const store = useBookmarks()
    await store.load(3, 4)
    await store.toggle(3, 'epubcfi(/6/2)', 'Chapter', 4)

    expect(await store.toggle(3, 'epubcfi(/6/2)', 'Chapter', 4)).toBe(true)

    expect(store.bookmarks.value).toEqual([])
    expect(await listQueuedOps(USER)).toEqual([])
  })

  it('still reports a request the server refused', async () => {
    apiMock.mockResolvedValue({ ok: false, status: 403 } as Response)
    const store = useBookmarks()
    await store.load(3, 4)

    expect(store.loadError.value).toBe('Failed to load')
    expect(await store.toggle(3, 'epubcfi(/6/2)', 'Chapter', 4)).toBe(false)
  })
})
