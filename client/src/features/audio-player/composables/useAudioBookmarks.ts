import { ref } from 'vue'
import type { AudiobookBookmark, CreateAudiobookBookmark } from '@bookorbit/types'
import { api } from '@/lib/api'
import { createUuid } from '@/lib/uuid'
import { readCachedJson } from '@/features/offline/lib/offline-cache'
import { offlineMarkList, queueMarkCreate, queueMarkDelete } from '@/features/offline/lib/offline-marks'
import { isNetworkFailure, isServerUnavailable } from '@/features/offline/lib/offline-network'
import { audiobookBookmarksUrl } from '@/features/offline/lib/offline-urls'

export type AudioBookmark = AudiobookBookmark

/** A bookmark made offline as the device queue holds it: under a temporary negative id until it is sent. */
type QueuedAudioBookmark = Omit<AudioBookmark, 'id'> & { id: number }

const QUEUED_ID = /^-\d+$/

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

function byPosition(list: AudioBookmark[]): AudioBookmark[] {
  return [...list].sort((a, b) => a.positionMs - b.positionMs)
}

/** Audiobook bookmarks; ones made offline wait in the device queue against `fileId`, like the reader's marks. */
export function useAudioBookmarks(bookId: number, fileId: number) {
  const bookmarks = ref<AudioBookmark[]>([])
  const url = audiobookBookmarksUrl(bookId)

  async function queuedBookmarks(): Promise<AudioBookmark[]> {
    const list = await offlineMarkList<QueuedAudioBookmark>('audio-bookmark', bookId, fileId).catch(() => null)
    return (list ?? []).map((item) => ({ ...item, id: String(item.id) }))
  }

  async function load() {
    const { res, unreachable } = await send(url)
    let list: AudioBookmark[] | null = null
    if (res?.ok) list = await res.json()
    else if (unreachable) list = (await readCachedJson<AudioBookmark[]>(url)) ?? []
    if (list === null) return
    bookmarks.value = byPosition([...list, ...(await queuedBookmarks())])
  }

  async function add(positionSeconds: number, title: string, chapterId?: string): Promise<AudioBookmark | null> {
    const body: CreateAudiobookBookmark = { clientId: createUuid(), positionMs: Math.round(positionSeconds * 1000), title, chapterId }
    const { res, unreachable } = await send(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    let created: AudioBookmark
    if (res?.ok) {
      created = await res.json()
    } else {
      if (!unreachable) return null
      // The clientId makes the later send safe to repeat.
      const now = new Date().toISOString()
      const queued = await queueMarkCreate<QueuedAudioBookmark>(
        'audio-bookmark',
        bookId,
        fileId,
        { ...body },
        { bookId, positionMs: body.positionMs, chapterId: chapterId ?? null, title, note: null, createdAt: now, updatedAt: now },
      )
      if (!queued) return null
      created = { ...queued, id: String(queued.id) }
    }
    bookmarks.value = byPosition([...bookmarks.value, created])
    return created
  }

  async function update(bookmarkId: string, patch: { title?: string; note?: string | null }): Promise<AudioBookmark | null> {
    const res = await api(`/api/v1/audiobooks/${bookId}/bookmarks/${bookmarkId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
    if (!res.ok) return null
    const updated: AudioBookmark = await res.json()
    bookmarks.value = bookmarks.value.map((b) => (b.id === bookmarkId ? updated : b))
    return updated
  }

  async function remove(bookmarkId: string) {
    if (QUEUED_ID.test(bookmarkId)) {
      // Not sent yet: cancelling the queued create is the whole delete.
      if (await queueMarkDelete('audio-bookmark', bookId, fileId, Number(bookmarkId))) {
        bookmarks.value = bookmarks.value.filter((b) => b.id !== bookmarkId)
      }
      return
    }
    const { res } = await send(`${url}/${bookmarkId}`, { method: 'DELETE' })
    if (res?.ok) {
      bookmarks.value = bookmarks.value.filter((b) => b.id !== bookmarkId)
    }
  }

  return { bookmarks, load, add, update, remove }
}
