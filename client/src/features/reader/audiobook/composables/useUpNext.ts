import { ref, shallowReadonly, watch } from 'vue'
import { useAuth } from '@/features/auth/composables/useAuth'

/** An audiobook waiting to play after the current one, with what the queue needs to show and open it. */
export interface UpNextItem {
  bookId: number
  /** The audio file the reader route opens. */
  fileId: number
  title: string
  authors: string[]
  coverVersion: string | null
}

/** A queue is a short hand-picked list; the cap only guards storage against runaway growth. */
export const UP_NEXT_LIMIT = 100

const items = ref<UpNextItem[]>([])
let loadedKey: string | null = null

function storageKey(userId: number | undefined): string {
  return `bookorbitpp:audiobook:upNext:${userId ?? 'anonymous'}`
}

function isItem(value: unknown): value is UpNextItem {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    Number.isInteger(item.bookId) &&
    Number.isInteger(item.fileId) &&
    typeof item.title === 'string' &&
    Array.isArray(item.authors) &&
    item.authors.every((author) => typeof author === 'string') &&
    (item.coverVersion === null || typeof item.coverVersion === 'string')
  )
}

function read(key: string): UpNextItem[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(raw) ? raw.filter(isItem).slice(0, UP_NEXT_LIMIT) : []
  } catch {
    return []
  }
}

function load(key: string) {
  if (loadedKey === key) return
  loadedKey = key
  items.value = read(key)
}

function persist() {
  if (loadedKey === null) return
  try {
    localStorage.setItem(loadedKey, JSON.stringify(items.value))
  } catch {
    // Storage full or blocked: the queue still works for this session.
  }
}

/**
 * The listener's Up Next queue of audiobooks, kept per user on this device. Shared by every caller,
 * so the player and an "add to Up Next" button elsewhere see the same list.
 */
export function useUpNext() {
  const { user } = useAuth()
  watch(
    () => user.value?.id,
    (id) => load(storageKey(id)),
    { immediate: true },
  )

  function has(bookId: number): boolean {
    return items.value.some((item) => item.bookId === bookId)
  }

  function add(item: UpNextItem): boolean {
    if (has(item.bookId) || items.value.length >= UP_NEXT_LIMIT) return false
    items.value = [...items.value, { ...item, authors: [...item.authors] }]
    persist()
    return true
  }

  function remove(bookId: number) {
    items.value = items.value.filter((item) => item.bookId !== bookId)
    persist()
  }

  /** Moves a book one place up (-1) or down (1). */
  function move(bookId: number, offset: -1 | 1) {
    const from = items.value.findIndex((item) => item.bookId === bookId)
    const to = from + offset
    if (from < 0 || to < 0 || to >= items.value.length) return
    const next = [...items.value]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved!)
    items.value = next
    persist()
  }

  function clear() {
    items.value = []
    persist()
  }

  /** Removes and returns the next book to play, skipping the one already playing. */
  function takeNext(currentBookId: number): UpNextItem | null {
    const next = items.value.find((item) => item.bookId !== currentBookId) ?? null
    items.value = items.value.filter((item) => item.bookId !== currentBookId && item !== next)
    persist()
    return next
  }

  return { items: shallowReadonly(items), has, add, remove, move, clear, takeNext }
}

/** Test seam: drops the in-memory queue so the next caller reloads it from storage. */
export function resetUpNextForTests() {
  items.value = []
  loadedKey = null
}
