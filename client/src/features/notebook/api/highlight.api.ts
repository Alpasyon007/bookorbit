import { ANNOTATION_PURGE_PENDING_DEVICE_SYNC } from '@bookorbit/types'
import { ApiError, apiSend } from '@/lib/api-json'

const ERR = 'bookorbitpp.notebook.trash.errors'

/** Soft delete through the per-book route, the same one the reader uses. */
export function trashHighlight(bookId: number, annotationId: number): Promise<void> {
  return apiSend(`/api/v1/books/${bookId}/annotations/${annotationId}`, { method: 'DELETE' }, `${ERR}.trash`)
}

export function restoreHighlight(annotationId: number): Promise<void> {
  return apiSend(`/api/v1/annotations/${annotationId}/restore`, { method: 'POST' }, `${ERR}.restore`)
}

export function purgeHighlight(annotationId: number): Promise<void> {
  return apiSend(`/api/v1/annotations/${annotationId}`, { method: 'DELETE' }, `${ERR}.purge`)
}

/** A synced device still has to acknowledge the deletion before the server lets it go for good. */
export function isPendingDeviceSync(reason: unknown): boolean {
  return reason instanceof ApiError && reason.errorCode === ANNOTATION_PURGE_PENDING_DEVICE_SYNC
}
