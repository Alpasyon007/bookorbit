import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

vi.mock('@/lib/api', () => ({ api: vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>() }))

import { api } from '@/lib/api'
import { createMemoryCache, setOfflineCacheForTests, writeCachedJson } from '@/features/offline/lib/offline-cache'
import { createMemoryBackend, setOfflineBackendForTests } from '@/features/offline/lib/offline-db'
import { listQueuedOps } from '@/features/offline/lib/offline-queue'
import { rememberOfflineUser } from '@/features/offline/lib/offline-user'
import { useReaderProgress } from '../useReaderProgress'

const USER = 7
const apiMock = vi.mocked(api)

function networkError() {
  return Object.assign(new Error('offline'), { name: 'NetworkError' })
}

describe('useReaderProgress offline', () => {
  beforeEach(() => {
    apiMock.mockReset()
    setOfflineBackendForTests(createMemoryBackend())
    setOfflineCacheForTests(createMemoryCache())
    rememberOfflineUser(USER)
  })

  afterEach(() => {
    setOfflineCacheForTests(undefined)
    rememberOfflineUser(null)
    vi.useRealTimers()
  })

  it('opens at the position saved on the device when the server cannot be reached', async () => {
    await writeCachedJson('/api/v1/reading-progress?fileId=42', {
      items: [
        {
          fileId: 42,
          percentage: 30,
          updatedAt: '2026-01-01T00:00:00.000Z',
          text: { cfi: 'epubcfi(/6/4)', page: 3, updatedAt: '2026-01-01T00:00:00.000Z' },
        },
      ],
    })
    apiMock.mockRejectedValue(networkError())
    const progress = useReaderProgress(1, 42, ref(0))

    await progress.load()

    expect(progress.cfi.value).toBe('epubcfi(/6/4)')
    expect(progress.percentage.value).toBe(30)
  })

  it('queues a page turn the server could not take and opens there next time', async () => {
    apiMock.mockRejectedValue(networkError())
    const progress = useReaderProgress(1, 42, ref(0))
    progress.onRelocate({ cfi: 'epubcfi(/6/10)', fraction: 0.5 })

    await progress.save()

    const queued = await listQueuedOps(USER)
    expect(queued.map((entry) => entry.op)).toMatchObject([
      { type: 'progress', fileId: 42, write: { fileId: 42, percentage: 50, text: { cfi: 'epubcfi(/6/10)' } } },
    ])
    const reopened = useReaderProgress(1, 42, ref(0))
    await reopened.load()
    expect(reopened.cfi.value).toBe('epubcfi(/6/10)')
  })

  it('queues a page turn the server answered as unavailable', async () => {
    apiMock.mockResolvedValue({ ok: false, status: 503, headers: new Headers() } as Response)
    const progress = useReaderProgress(1, 42, ref(0))
    progress.onRelocate({ cfi: 'epubcfi(/6/12)', fraction: 0.6 })

    await progress.save()

    expect(await listQueuedOps(USER)).toHaveLength(1)
  })
})
