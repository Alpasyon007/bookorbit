import { beforeEach, describe, expect, it } from 'vitest'
import { createMemoryBackend, setOfflineBackendForTests } from '../lib/offline-db'
import { enqueueOfflineOp, listQueuedOps, rememberServerMarkId, resolveMarkId } from '../lib/offline-queue'

const USER = 7

function progress(fileId: number, percentage: number, kind: 'text' | 'narration' = 'text') {
  return { type: 'progress' as const, fileId, write: { fileId, kind, percentage } }
}

async function ops() {
  return (await listQueuedOps(USER)).map((entry) => entry.op)
}

describe('offline queue', () => {
  beforeEach(() => {
    setOfflineBackendForTests(createMemoryBackend())
  })

  it('keeps only the newest position per file and kind, in the order they were made', async () => {
    await enqueueOfflineOp(USER, progress(1, 10))
    await enqueueOfflineOp(USER, progress(2, 5))
    await enqueueOfflineOp(USER, progress(1, 20, 'narration'))
    await enqueueOfflineOp(USER, progress(1, 30))

    expect(await ops()).toEqual([progress(2, 5), progress(1, 20, 'narration'), progress(1, 30)])
  })

  it('keeps each user apart', async () => {
    await enqueueOfflineOp(USER, progress(1, 10))
    await enqueueOfflineOp(99, progress(1, 50))

    expect(await ops()).toEqual([progress(1, 10)])
    expect((await listQueuedOps(99)).map((entry) => entry.op)).toEqual([progress(1, 50)])
  })

  it('folds an edit of a mark made offline into its pending create', async () => {
    await enqueueOfflineOp(USER, {
      type: 'mark-create',
      mark: 'bookmark',
      bookId: 3,
      fileId: 4,
      tempId: -5,
      body: { title: 'A' },
      display: { title: 'A' },
    })
    await enqueueOfflineOp(USER, { type: 'mark-update', mark: 'bookmark', bookId: 3, fileId: 4, targetId: -5, patch: { title: 'B', note: 'n' } })

    expect(await ops()).toEqual([
      {
        type: 'mark-create',
        mark: 'bookmark',
        bookId: 3,
        fileId: 4,
        tempId: -5,
        body: { title: 'B', note: 'n' },
        display: { title: 'B', note: 'n' },
      },
    ])
  })

  it('cancels a mark made offline when it is deleted before it was sent', async () => {
    await enqueueOfflineOp(USER, { type: 'mark-create', mark: 'annotation', bookId: 3, fileId: 4, tempId: -5, body: {}, display: {} })
    await enqueueOfflineOp(USER, { type: 'mark-delete', mark: 'annotation', bookId: 3, fileId: 4, targetId: -5 })

    expect(await ops()).toEqual([])
  })

  it('merges repeated edits of a server mark and drops them when it is deleted', async () => {
    await enqueueOfflineOp(USER, { type: 'mark-update', mark: 'annotation', bookId: 3, fileId: 4, targetId: 11, patch: { color: 'red' } })
    await enqueueOfflineOp(USER, { type: 'mark-update', mark: 'annotation', bookId: 3, fileId: 4, targetId: 11, patch: { note: 'x' } })
    expect(await ops()).toEqual([{ type: 'mark-update', mark: 'annotation', bookId: 3, fileId: 4, targetId: 11, patch: { color: 'red', note: 'x' } }])

    await enqueueOfflineOp(USER, { type: 'mark-delete', mark: 'annotation', bookId: 3, fileId: 4, targetId: 11 })
    expect(await ops()).toEqual([{ type: 'mark-delete', mark: 'annotation', bookId: 3, fileId: 4, targetId: 11 }])
  })

  it('maps a temporary mark id to the id the server gave it', async () => {
    expect(await resolveMarkId(-5)).toBe(-5)
    await rememberServerMarkId(-5, 42)
    expect(await resolveMarkId(-5)).toBe(42)
    expect(await resolveMarkId(8)).toBe(8)
  })
})
