import { ApiError } from '@/lib/api-json'

/**
 * The notebook reads the BookOrbit++ routes. A server without them answers 404, and one that keeps
 * them to other clients answers 403: both mean the notebook is not offered there, not that it failed.
 */
export function isNotebookUnavailable(reason: unknown): boolean {
  if (!(reason instanceof ApiError)) return false
  if (reason.status === 404) return true
  if (reason.status !== 403) return false
  return reason.errorCode === null || reason.errorCode.startsWith('APP_ATTEST') || reason.errorCode === 'API_KEY_ROUTE_FORBIDDEN'
}
