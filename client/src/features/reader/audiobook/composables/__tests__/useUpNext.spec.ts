import { nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetUpNextForTests, UP_NEXT_LIMIT, useUpNext, type UpNextItem } from '../useUpNext'

const user = ref<{ id: number } | null>({ id: 1 })
vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user }) }))

function item(bookId: number): UpNextItem {
  return { bookId, fileId: bookId * 10, title: `Book ${bookId}`, authors: ['Ada Vance'], coverVersion: null }
}

const KEY = 'bookorbitpp:audiobook:upNext:1'

describe('useUpNext', () => {
  beforeEach(() => {
    localStorage.clear()
    resetUpNextForTests()
    user.value = { id: 1 }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('queues books once each and keeps them for the user', () => {
    const upNext = useUpNext()

    expect(upNext.add(item(1))).toBe(true)
    expect(upNext.add(item(2))).toBe(true)
    expect(upNext.add(item(1))).toBe(false)

    expect(upNext.items.value.map((entry) => entry.bookId)).toEqual([1, 2])
    expect(JSON.parse(localStorage.getItem(KEY)!)).toHaveLength(2)
  })

  it('shares one queue between callers', () => {
    useUpNext().add(item(3))
    expect(useUpNext().has(3)).toBe(true)
  })

  it('reorders, removes and clears', () => {
    const upNext = useUpNext()
    ;[1, 2, 3].forEach((id) => upNext.add(item(id)))

    upNext.move(3, -1)
    upNext.move(1, -1)
    expect(upNext.items.value.map((entry) => entry.bookId)).toEqual([1, 3, 2])

    upNext.remove(3)
    expect(upNext.items.value.map((entry) => entry.bookId)).toEqual([1, 2])

    upNext.clear()
    expect(upNext.items.value).toEqual([])
    expect(localStorage.getItem(KEY)).toBe('[]')
  })

  it('hands out the next book and skips the one playing', () => {
    const upNext = useUpNext()
    ;[7, 8, 9].forEach((id) => upNext.add(item(id)))

    expect(upNext.takeNext(7)?.bookId).toBe(8)
    expect(upNext.items.value.map((entry) => entry.bookId)).toEqual([9])
    expect(upNext.takeNext(9)).toBeNull()
    expect(upNext.items.value).toEqual([])
  })

  it('keeps a separate queue per user', async () => {
    const upNext = useUpNext()
    upNext.add(item(1))

    user.value = { id: 2 }
    await nextTick()
    expect(upNext.items.value).toEqual([])

    user.value = { id: 1 }
    await nextTick()
    expect(upNext.items.value.map((entry) => entry.bookId)).toEqual([1])
  })

  it('ignores corrupt or foreign storage entries', () => {
    localStorage.setItem(KEY, JSON.stringify([item(1), { bookId: 'x' }, null, { ...item(2), authors: [3] }]))
    expect(useUpNext().items.value.map((entry) => entry.bookId)).toEqual([1])

    resetUpNextForTests()
    localStorage.setItem(KEY, '{not json')
    expect(useUpNext().items.value).toEqual([])
  })

  it('stops growing at the limit', () => {
    const upNext = useUpNext()
    for (let id = 1; id <= UP_NEXT_LIMIT; id++) upNext.add(item(id))
    expect(upNext.add(item(UP_NEXT_LIMIT + 1))).toBe(false)
    expect(upNext.items.value).toHaveLength(UP_NEXT_LIMIT)
  })
})
