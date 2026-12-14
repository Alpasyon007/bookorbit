import { computed, ref } from 'vue'
import { api } from '@/lib/api'
import { jsonBody } from '@/lib/api-json'
import { offlineMarkList, queueMarkCreate, queueMarkDelete, queueMarkUpdate, rememberMarks } from '@/features/offline/lib/offline-marks'
import { isNetworkFailure, isServerUnavailable } from '@/features/offline/lib/offline-network'
import { resolveMarkId } from '@/features/offline/lib/offline-queue'

export interface Bookmark {
  id: number
  bookId: number
  cfi: string | null
  title: string
  note?: string | null
  createdAt: string
}

export interface BookmarkPatch {
  title: string
  note: string | null
}

/** `unreachable`: the server could not take it now, so the change can wait on the device. */
interface Sent {
  res: Response | null
  unreachable: boolean
}

async function send(path: string, init?: RequestInit): Promise<Sent> {
  try {
    const res = await (init ? api(path, init) : api(path))
    return { res, unreachable: isServerUnavailable(res?.status) }
  } catch (error) {
    return { res: null, unreachable: isNetworkFailure(error) }
  }
}

export function useBookmarks() {
  const bookmarks = ref<Bookmark[]>([])
  const currentCfi = ref<string | null>(null)
  const loadError = ref<string | null>(null)
  // The file whose marks are shown; changes made offline are queued against it.
  let readerFile: number | null = null

  const isCurrentCfiBookmarked = computed(() => {
    if (!currentCfi.value) return false
    return bookmarks.value.some((b) => b.cfi === currentCfi.value)
  })

  function setCfi(cfi: string | null) {
    currentCfi.value = cfi
  }

  async function load(bookId: number, readerFileId?: number) {
    loadError.value = null
    readerFile = readerFileId ?? null
    const { res, unreachable } = await send(`/api/v1/books/${bookId}/bookmarks${readerFileId != null ? `?readerFileId=${readerFileId}` : ''}`)
    if (!res?.ok) {
      const offline = unreachable && readerFileId != null ? await offlineMarkList<Bookmark>('bookmark', bookId, readerFileId) : null
      if (offline) bookmarks.value = offline
      else loadError.value = 'Failed to load'
      return
    }
    bookmarks.value = await res.json()
    if (readerFileId != null) void rememberMarks('bookmark', bookId, readerFileId, bookmarks.value).catch(() => {})
  }

  async function toggle(bookId: number, cfi: string, title: string, bookFileId?: number): Promise<boolean> {
    const existing = bookmarks.value.find((b) => b.cfi === cfi)
    if (existing) return remove(bookId, existing.id)

    const body = { cfi, title, ...(bookFileId != null ? { bookFileId } : {}) }
    const { res, unreachable } = await send(`/api/v1/books/${bookId}/bookmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res?.ok) {
      if (!unreachable || bookFileId == null) return false
      const queued = await queueMarkCreate<Bookmark>('bookmark', bookId, bookFileId, body, {
        bookId,
        cfi,
        title,
        note: null,
        createdAt: new Date().toISOString(),
      })
      if (!queued) return false
      bookmarks.value = [...bookmarks.value, queued]
      return true
    }
    const created: Bookmark = await res.json()
    bookmarks.value = [...bookmarks.value, created]
    return true
  }

  // Both fields are always sent: an omitted note would leave the old one in place.
  async function update(bookId: number, bookmarkId: number, patch: BookmarkPatch): Promise<boolean> {
    const id = await resolveMarkId(bookmarkId)
    // A bookmark made offline and not sent yet has no server row: its edit waits with it.
    const { res, unreachable } =
      id < 0 ? { res: null, unreachable: true } : await send(`/api/v1/books/${bookId}/bookmarks/${id}`, jsonBody('PATCH', patch))
    if (!res?.ok) {
      if (!unreachable || readerFile === null) return false
      if (!(await queueMarkUpdate('bookmark', bookId, readerFile, bookmarkId, { ...patch }))) return false
      bookmarks.value = bookmarks.value.map((b) => (b.id === bookmarkId ? { ...b, title: patch.title, note: patch.note ?? null } : b))
      return true
    }
    const updated: Bookmark = await res.json()
    bookmarks.value = bookmarks.value.map((b) => (b.id === bookmarkId ? { ...b, title: updated.title, note: updated.note ?? null } : b))
    return true
  }

  async function remove(bookId: number, bookmarkId: number): Promise<boolean> {
    const id = await resolveMarkId(bookmarkId)
    const { res, unreachable } =
      id < 0
        ? { res: null, unreachable: true }
        : await send(`/api/v1/books/${bookId}/bookmarks/${id}`, {
            method: 'DELETE',
          })
    if (!res?.ok) {
      if (!unreachable || readerFile === null) return false
      if (!(await queueMarkDelete('bookmark', bookId, readerFile, bookmarkId))) return false
    }
    bookmarks.value = bookmarks.value.filter((b) => b.id !== bookmarkId)
    return true
  }

  return {
    bookmarks,
    isCurrentCfiBookmarked,
    currentCfi,
    loadError,
    setCfi,
    load,
    toggle,
    update,
    remove,
  }
}
