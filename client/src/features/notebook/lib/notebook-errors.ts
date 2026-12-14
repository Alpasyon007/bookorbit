import { ApiError } from '@/lib/api-json'

/**
 * Upstream reserves the notebook routes for attested phone apps. A server that has not opened them
 * to browser sessions answers 403 with an App Attest code, which is a setting, not a failure.
 */
export function isNotebookUnavailable(reason: unknown): boolean {
  if (!(reason instanceof ApiError) || reason.status !== 403) return false
  return reason.errorCode === null || reason.errorCode.startsWith('APP_ATTEST') || reason.errorCode === 'API_KEY_ROUTE_FORBIDDEN'
}
