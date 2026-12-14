import type { AnnotationListResponse } from '@bookorbit/types'
import type { Sender } from './offline-download'
import { marksSnapshotKey, writeSnapshot } from './offline-queue'
import type { OfflineDownloadRecord } from './offline-records'

const PAGE_SIZE = 100
/** A book with more highlights than this keeps the first pages offline; the rest load when back online. */
const MAX_PAGES = 50

async function fetchAnnotations(send: Sender, bookId: number, fileId: number): Promise<unknown[] | null> {
  const items: unknown[] = []
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const response = await send(`/api/v1/books/${bookId}/annotations?page=${page}&pageSize=${PAGE_SIZE}&readerFileId=${fileId}`)
    if (!response.ok) return items.length > 0 ? items : null
    const body = (await response.json()) as AnnotationListResponse
    items.push(...body.items)
    if (items.length >= body.total || body.items.length === 0) break
  }
  return items
}

/** Saves the file's bookmarks and highlights with the download, so the reader shows them offline. */
export async function snapshotMarks(send: Sender, record: OfflineDownloadRecord): Promise<void> {
  if (record.kind === 'audiobook') return
  const { userId, bookId, fileId } = record
  if (record.kind === 'ebook') {
    const response = await send(`/api/v1/books/${bookId}/bookmarks?readerFileId=${fileId}`)
    if (response.ok) await writeSnapshot(marksSnapshotKey(userId, 'bookmark', bookId, fileId), await response.json())
  }
  const annotations = await fetchAnnotations(send, bookId, fileId)
  if (annotations) await writeSnapshot(marksSnapshotKey(userId, 'annotation', bookId, fileId), annotations)
}
