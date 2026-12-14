import { describe, expect, it, vi } from 'vitest'
import { useCursorPager } from '../useCursorPager'

interface Row {
  id: number
}
interface Page {
  items: Row[]
  nextCursor: string | null
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function pager(fetchPage: (cursor: string | null) => Promise<Page>) {
  return useCursorPager<Row, Page>({ fetchPage, itemsOf: (page) => page.items, keyOf: (row) => String(row.id) })
}

describe('useCursorPager', () => {
  it('loads the first page, then appends the next one without duplicates', async () => {
    const fetchPage = vi
      .fn<(cursor: string | null) => Promise<Page>>()
      .mockResolvedValueOnce({ items: [{ id: 1 }, { id: 2 }], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [{ id: 2 }, { id: 3 }], nextCursor: null })
    const list = pager(fetchPage)

    await list.reload()
    expect(list.items.value.map((row) => row.id)).toEqual([1, 2])
    expect(list.hasMore.value).toBe(true)

    await list.loadMore()
    expect(fetchPage).toHaveBeenLastCalledWith('c1')
    expect(list.items.value.map((row) => row.id)).toEqual([1, 2, 3])
    expect(list.hasMore.value).toBe(false)

    await list.loadMore()
    expect(fetchPage).toHaveBeenCalledTimes(2)
  })

  it('ignores a page that a newer reload overtook', async () => {
    const slow = deferred<Page>()
    const fetchPage = vi
      .fn<(cursor: string | null) => Promise<Page>>()
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({ items: [{ id: 9 }], nextCursor: null })
    const list = pager(fetchPage)

    const first = list.reload()
    await list.reload()
    slow.resolve({ items: [{ id: 1 }], nextCursor: 'stale' })
    await first

    expect(list.items.value.map((row) => row.id)).toEqual([9])
    expect(list.hasMore.value).toBe(false)
    expect(list.loading.value).toBe(false)
  })

  it('keeps the error and clears rows when the first page fails', async () => {
    const failure = new Error('boom')
    const list = pager(vi.fn<(cursor: string | null) => Promise<Page>>().mockRejectedValue(failure))

    await list.reload()

    expect(list.error.value).toBe(failure)
    expect(list.items.value).toEqual([])
    expect(list.loaded.value).toBe(false)
  })

  it('removes and reinserts rows by key', async () => {
    const list = pager(
      vi.fn<(cursor: string | null) => Promise<Page>>().mockResolvedValue({ items: [{ id: 1 }, { id: 2 }, { id: 3 }], nextCursor: null }),
    )
    await list.reload()

    const index = list.indexOf('2')
    const removed = list.remove('2')
    expect(list.items.value.map((row) => row.id)).toEqual([1, 3])

    list.insertAt(index, removed!)
    expect(list.items.value.map((row) => row.id)).toEqual([1, 2, 3])
  })
})
