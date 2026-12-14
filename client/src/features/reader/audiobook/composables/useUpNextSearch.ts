import { onUnmounted, ref, watch } from 'vue'
import { AUDIO_FORMAT_LIST, isAudioFormat, type BookCard, type BookQuery, type BooksPage } from '@bookorbit/types'
import { api } from '@/lib/api'
import type { UpNextItem } from './useUpNext'

const PAGE_SIZE = 8
const DEBOUNCE_MS = 300
const MIN_QUERY_LENGTH = 2

/** Turns a library card into a queue entry, or null when the book has no audio file to open. */
export function upNextItemFromCard(card: BookCard): UpNextItem | null {
  const audio = card.files.find((file) => file.format !== null && isAudioFormat(file.format))
  if (!audio) return null
  return {
    bookId: card.id,
    fileId: audio.id,
    title: card.title ?? '',
    authors: [...card.authors],
    coverVersion: card.hasCover ? card.coverVersion : null,
  }
}

/** Finds audiobooks to add to Up Next: a short, debounced title/author search limited to audio formats. */
export function useUpNextSearch() {
  const query = ref('')
  const results = ref<UpNextItem[]>([])
  const loading = ref(false)
  const failed = ref(false)
  let timer: ReturnType<typeof setTimeout> | null = null
  let controller: AbortController | null = null

  function cancelPending() {
    if (timer !== null) clearTimeout(timer)
    timer = null
    controller?.abort()
    controller = null
  }

  async function search(q: string) {
    const request = new AbortController()
    controller = request
    loading.value = true
    failed.value = false
    try {
      const body: BookQuery = {
        q,
        filter: { type: 'group', join: 'AND', rules: [{ type: 'rule', field: 'format', operator: 'includesAny', value: [...AUDIO_FORMAT_LIST] }] },
        sort: [{ field: 'title', dir: 'asc' }],
        pagination: { page: 1, size: PAGE_SIZE },
      }
      const res = await api('/api/v1/books/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: request.signal,
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const page = (await res.json()) as BooksPage
      if (request !== controller) return
      results.value = page.items.map(upNextItemFromCard).filter((item): item is UpNextItem => item !== null)
    } catch {
      if (request !== controller) return
      results.value = []
      failed.value = true
    } finally {
      if (request === controller) {
        loading.value = false
        controller = null
      }
    }
  }

  watch(query, (value) => {
    cancelPending()
    const q = value.trim()
    if (q.length < MIN_QUERY_LENGTH) {
      results.value = []
      loading.value = false
      failed.value = false
      return
    }
    loading.value = true
    timer = setTimeout(() => {
      timer = null
      void search(q)
    }, DEBOUNCE_MS)
  })

  onUnmounted(cancelPending)

  return { query, results, loading, failed, minQueryLength: MIN_QUERY_LENGTH }
}
