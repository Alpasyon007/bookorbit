import { ref } from 'vue'
import type { AnnotationItem, AnnotationListResponse } from '@bookorbit/types'
import { api } from '@/lib/api'
import { offlineMarkList, queueMarkCreate, queueMarkDelete, queueMarkUpdate, rememberMarks } from '@/features/offline/lib/offline-marks'
import { isNetworkFailure, isServerUnavailable } from '@/features/offline/lib/offline-network'
import { resolveMarkId } from '@/features/offline/lib/offline-queue'

export type Annotation = AnnotationItem

export interface AnnotationPatch {
  note?: string | null
  color?: string
  style?: string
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

export function useAnnotations() {
  const annotations = ref<Annotation[]>([])
  const loadError = ref<string | null>(null)
  // The file whose highlights are shown; changes made offline are queued against it.
  let readerFile: number | null = null

  async function loadOffline(bookId: number, readerFileId: number): Promise<boolean> {
    const offline = await offlineMarkList<Annotation>('annotation', bookId, readerFileId)
    if (!offline) return false
    annotations.value = offline
    return true
  }

  async function load(bookId: number, readerFileId?: number) {
    loadError.value = null
    readerFile = readerFileId ?? null
    if (readerFileId != null) {
      const loaded: Annotation[] = []
      for (let page = 1; ; page += 1) {
        const { res, unreachable } = await send(`/api/v1/books/${bookId}/annotations?page=${page}&pageSize=100&readerFileId=${readerFileId}`)
        if (!res?.ok) {
          if (!(unreachable && (await loadOffline(bookId, readerFileId)))) loadError.value = 'Failed to load'
          return
        }
        const result: AnnotationListResponse = await res.json()
        loaded.push(...result.items)
        if (loaded.length >= result.total || result.items.length === 0) break
      }
      annotations.value = loaded
      void rememberMarks('annotation', bookId, readerFileId, loaded).catch(() => {})
      return
    }
    const { res } = await send(`/api/v1/books/${bookId}/annotations`)
    if (!res?.ok) {
      loadError.value = 'Failed to load'
      return
    }
    annotations.value = await res.json()
  }

  async function create(
    bookId: number,
    data: { cfi: string; bookFileId?: number; text: string; color: string; style: string; note?: string | null; chapterTitle?: string | null },
  ): Promise<Annotation | null> {
    const { res, unreachable } = await send(`/api/v1/books/${bookId}/annotations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    if (!res?.ok) {
      if (!unreachable || data.bookFileId == null) return null
      const now = new Date().toISOString()
      const queued = await queueMarkCreate<Annotation>(
        'annotation',
        bookId,
        data.bookFileId,
        { ...data },
        {
          bookId,
          cfi: data.cfi,
          jumpFileId: data.bookFileId,
          pageno: null,
          text: data.text,
          color: data.color,
          style: data.style,
          note: data.note ?? null,
          chapterTitle: data.chapterTitle ?? null,
          origin: 'web',
          positionStatus: null,
          chapterIndex: null,
          highlightedAt: now,
          createdAt: now,
        },
      )
      if (queued) annotations.value = [...annotations.value, queued]
      return queued
    }
    const created: Annotation = await res.json()
    annotations.value = [...annotations.value, created]
    return created
  }

  async function update(bookId: number, id: number, data: AnnotationPatch): Promise<Annotation | null> {
    const targetId = await resolveMarkId(id)
    // A highlight made offline and not sent yet has no server row: its edit waits with it.
    const { res, unreachable } =
      targetId < 0
        ? { res: null, unreachable: true }
        : await send(`/api/v1/books/${bookId}/annotations/${targetId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          })
    if (!res?.ok) {
      const existing = annotations.value.find((annotation) => annotation.id === id)
      if (!unreachable || readerFile === null || !existing) return null
      if (!(await queueMarkUpdate('annotation', bookId, readerFile, id, { ...data }))) return null
      const patched: Annotation = { ...existing, ...data }
      annotations.value = annotations.value.map((a) => (a.id === id ? patched : a))
      return patched
    }

    const canonical: Annotation = await res.json()
    const existing = annotations.value.find((annotation) => annotation.id === id)
    const updated: Annotation = existing
      ? {
          ...canonical,
          cfi: existing.cfi,
          jumpFileId: existing.jumpFileId,
          positionStatus: existing.positionStatus,
          chapterIndex: existing.chapterIndex,
        }
      : canonical
    annotations.value = annotations.value.map((a) => (a.id === id ? updated : a))
    return updated
  }

  function updateNote(bookId: number, id: number, note: string | null): Promise<Annotation | null> {
    return update(bookId, id, { note })
  }

  async function remove(bookId: number, id: number): Promise<boolean> {
    const targetId = await resolveMarkId(id)
    const { res, unreachable } =
      targetId < 0
        ? { res: null, unreachable: true }
        : await send(`/api/v1/books/${bookId}/annotations/${targetId}`, {
            method: 'DELETE',
          })
    if (!res?.ok) {
      if (!unreachable || readerFile === null) return false
      if (!(await queueMarkDelete('annotation', bookId, readerFile, id))) return false
    }
    annotations.value = annotations.value.filter((a) => a.id !== id)
    return true
  }

  return { annotations, loadError, load, create, update, updateNote, remove }
}
