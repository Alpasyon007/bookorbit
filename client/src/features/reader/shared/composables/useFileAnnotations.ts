import { computed, ref } from 'vue'
import type { AnnotationItem, AnnotationListResponse, AnnotationPagePosition, AnnotationPdfPosition } from '@bookorbit/types'
import { api, getValidToken } from '@/lib/api'
import { offlineMarkList, queueMarkCreate, queueMarkDelete, queueMarkUpdate, rememberMarks } from '@/features/offline/lib/offline-marks'
import { isNetworkFailure, isServerUnavailable } from '@/features/offline/lib/offline-network'
import { resolveMarkId } from '@/features/offline/lib/offline-queue'

export interface FileAnnotationPatch {
  note?: string | null
  color?: string
  style?: string
}

interface CreateFileAnnotationBase {
  bookFileId: number
  text: string
  color: string
  style: string
  note?: string | null
}

/** A PDF highlight carries its geometry; a comic or DjVu page note carries only its page. */
export type CreateFileAnnotationInput = CreateFileAnnotationBase & ({ pdf: AnnotationPdfPosition } | { page: AnnotationPagePosition })

/**
 * REST client and reactive store for the annotations made in one file of a book, for the
 * page-based readers (PDF, comics and DjVu). Talks to the same `/books/:bookId/annotations`
 * endpoints as the EPUB reader; only the create payload carries a page-based position
 * instead of a CFI.
 */
const PAGE_SIZE = 100

export function useFileAnnotations(bookId: number, bookFileId: number) {
  const annotations = ref<AnnotationItem[]>([])
  const total = ref(0)
  const loadError = ref(false)
  const loading = ref(false)
  const loadingMore = ref(false)
  const nextPage = ref(1)
  const hasMore = computed(() => annotations.value.length < total.value)
  let mutationRevision = 0

  async function fetchAnnotationPage(page: number): Promise<Response> {
    const token = await getValidToken()
    const headers = new Headers()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    return fetch(annotationPageUrl(page), { headers, credentials: 'include' })
  }

  async function fetchStableAnnotationPage(pageNumber: number): Promise<AnnotationListResponse | null> {
    while (true) {
      const requestRevision = mutationRevision
      const res = await fetchAnnotationPage(pageNumber)
      if (!res.ok) return null
      const page: AnnotationListResponse = await res.json()
      if (requestRevision === mutationRevision) return page
    }
  }

  async function load() {
    if (loading.value) return false
    loading.value = true
    loadError.value = false
    annotations.value = []
    total.value = 0
    nextPage.value = 1
    try {
      const page = await fetchStableAnnotationPage(1)
      if (!page) {
        if (await loadOffline()) return true
        loadError.value = true
        return false
      }
      annotations.value = page.items
      total.value = page.total
      nextPage.value = 2
      if (page.items.length >= page.total) void rememberMarks('annotation', bookId, bookFileId, page.items).catch(() => {})
      return true
    } catch {
      if (await loadOffline()) return true
      loadError.value = true
      return false
    } finally {
      loading.value = false
    }
  }

  /** The highlights saved with a download, with offline changes laid over them. */
  async function loadOffline(): Promise<boolean> {
    const offline = await offlineMarkList<AnnotationItem>('annotation', bookId, bookFileId)
    if (!offline) return false
    annotations.value = offline
    total.value = offline.length
    nextPage.value = 2
    return true
  }

  /** Runs a write; `unreachable` when the server could not take it now, so it can wait on the device. */
  async function send(path: string, init: RequestInit): Promise<{ res: Response | null; unreachable: boolean }> {
    try {
      const res = await api(path, init)
      return { res, unreachable: isServerUnavailable(res?.status) }
    } catch (error) {
      return { res: null, unreachable: isNetworkFailure(error) }
    }
  }

  async function loadMore() {
    if (loading.value || loadingMore.value || !hasMore.value) return false
    loadingMore.value = true
    loadError.value = false
    try {
      const page = await fetchStableAnnotationPage(nextPage.value)
      if (!page) {
        loadError.value = true
        return false
      }
      const knownIds = new Set(annotations.value.map((annotation) => annotation.id))
      annotations.value = [...annotations.value, ...page.items.filter((annotation) => !knownIds.has(annotation.id))]
      total.value = page.total
      nextPage.value += 1
      return true
    } catch {
      loadError.value = true
      return false
    } finally {
      loadingMore.value = false
    }
  }

  function annotationPageUrl(page: number) {
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
      sortBy: 'position',
      sortDir: 'asc',
      bookFileId: String(bookFileId),
    })
    return `/api/v1/books/${bookId}/annotations?${query.toString()}`
  }

  async function create(input: CreateFileAnnotationInput): Promise<AnnotationItem | null> {
    const { res, unreachable } = await send(`/api/v1/books/${bookId}/annotations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    let created: AnnotationItem | null = null
    if (res?.ok) created = await res.json()
    else if (unreachable) created = await queueCreate(input)
    if (!created) return null
    annotations.value = [...annotations.value, created]
    total.value += 1
    mutationRevision += 1
    return created
  }

  /** A highlight made offline: shown at once with a temporary id, sent when the server is back. */
  function queueCreate(input: CreateFileAnnotationInput): Promise<AnnotationItem | null> {
    const now = new Date().toISOString()
    return queueMarkCreate<AnnotationItem>(
      'annotation',
      bookId,
      bookFileId,
      { ...input },
      {
        bookId,
        cfi: null,
        jumpFileId: bookFileId,
        pageno: null,
        text: input.text,
        color: input.color,
        style: input.style,
        note: input.note ?? null,
        chapterTitle: null,
        origin: 'web',
        positionStatus: null,
        chapterIndex: null,
        highlightedAt: now,
        createdAt: now,
        ...('pdf' in input ? { pdf: input.pdf } : { page: input.page }),
      },
    )
  }

  async function update(id: number, patch: FileAnnotationPatch): Promise<AnnotationItem | null> {
    const targetId = await resolveMarkId(id)
    // A highlight made offline and not sent yet has no server row: its edit waits with it.
    const { res, unreachable } =
      targetId < 0
        ? { res: null, unreachable: true }
        : await send(`/api/v1/books/${bookId}/annotations/${targetId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch),
          })
    let updated: AnnotationItem | null = null
    if (res?.ok) {
      updated = await res.json()
    } else {
      const existing = annotations.value.find((a) => a.id === id)
      if (!unreachable || !existing || !(await queueMarkUpdate('annotation', bookId, bookFileId, id, { ...patch }))) return null
      updated = { ...existing, ...patch }
    }
    annotations.value = annotations.value.map((a) => (a.id === id ? updated! : a))
    mutationRevision += 1
    return updated
  }

  async function remove(id: number): Promise<boolean> {
    const targetId = await resolveMarkId(id)
    const { res, unreachable } =
      targetId < 0
        ? { res: null, unreachable: true }
        : await send(`/api/v1/books/${bookId}/annotations/${targetId}`, {
            method: 'DELETE',
          })
    if (!res?.ok && !(unreachable && (await queueMarkDelete('annotation', bookId, bookFileId, id)))) return false
    annotations.value = annotations.value.filter((a) => a.id !== id)
    total.value = Math.max(0, total.value - 1)
    mutationRevision += 1
    return true
  }

  return {
    annotations,
    total,
    loadError,
    loading,
    loadingMore,
    hasMore,
    load,
    loadMore,
    create,
    update,
    remove,
  }
}
