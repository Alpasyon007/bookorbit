import type {
  AppInfoResponse,
  LocateTextRequest,
  LocateTextResponse,
  VisionScanRequest,
  VisionScanResponse,
  VisualMatchRequest,
  VisualMatchResponse,
} from '@bookorbit/types'
import { api, NetworkError } from '@/lib/api'
import { PhotoUnreadableError } from '../lib/photo'

/** Every way a scan can fail that the screens word differently. */
export type ScanFailure =
  | 'photoScansOff'
  | 'budget'
  | 'timeout'
  | 'refused'
  | 'photoInvalid'
  | 'provider'
  | 'routesClosed'
  | 'throttled'
  | 'notEpub'
  | 'fileUnavailable'
  | 'noBarcode'
  | 'network'
  | 'unknown'

export class ScanError extends Error {
  readonly failure: ScanFailure

  constructor(failure: ScanFailure) {
    super(failure)
    this.name = 'ScanError'
    this.failure = failure
  }
}

const VISION_SCAN_FAILURES: Record<string, ScanFailure> = {
  VISION_SCAN_OFF: 'photoScansOff',
  VISION_SCAN_BUDGET: 'budget',
  VISION_SCAN_TIMEOUT: 'timeout',
  VISION_SCAN_REFUSED: 'refused',
  VISION_SCAN_IMAGE_INVALID: 'photoInvalid',
  VISION_SCAN_PROVIDER: 'provider',
}

type Route = 'vision-scan' | 'match' | 'locate-text'

/** What a refused request means, read from its status and `errorCode`. */
export async function failureOf(response: Response, route: Route): Promise<ScanFailure> {
  if (response.status === 429) return 'throttled'
  if (response.status === 413) return 'photoInvalid'
  const body = (await response.json().catch(() => null)) as { errorCode?: unknown } | null
  const code = typeof body?.errorCode === 'string' ? body.errorCode : null
  // Upstream keeps these routes for its signed apps; the fork opens them with FORK_OPEN_APP_ROUTES.
  if (code?.startsWith('APP_ATTEST_')) return 'routesClosed'
  if (route === 'vision-scan' && code?.startsWith('VISION_SCAN_')) return VISION_SCAN_FAILURES[code] ?? 'provider'
  if (route === 'locate-text' && response.status === 400) return 'notEpub'
  if (route === 'locate-text' && response.status === 404) return 'fileUnavailable'
  return 'unknown'
}

/** Any failure as a scan failure; null for a cancelled request, which needs no message. */
export function scanFailureOf(reason: unknown): ScanFailure | null {
  if (reason instanceof DOMException && reason.name === 'AbortError') return null
  if (reason instanceof ScanError) return reason.failure
  if (reason instanceof PhotoUnreadableError) return 'photoInvalid'
  if (reason instanceof NetworkError) return 'network'
  return 'unknown'
}

async function postJson<T>(path: string, body: unknown, route: Route, signal?: AbortSignal): Promise<T> {
  const response = await api(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.ok) throw new ScanError(await failureOf(response, route))
  return (await response.json()) as T
}

/** The server's AI model reads the books in the photo and matches them to the reader's libraries. */
export function visionScan(request: VisionScanRequest, signal?: AbortSignal): Promise<VisionScanResponse> {
  return postJson('/api/v1/mobile/vision-scan', request, 'vision-scan', signal)
}

/** Library books named by text or an ISBN read on the device. No AI involved. */
export function visualMatch(request: VisualMatchRequest, signal?: AbortSignal): Promise<VisualMatchResponse> {
  return postJson('/api/v1/mobile/visual-match', request, 'match', signal)
}

export function locateText(fileId: number, request: LocateTextRequest, signal?: AbortSignal): Promise<LocateTextResponse> {
  return postJson(`/api/v1/mobile/books/files/${fileId}/locate-text`, request, 'locate-text', signal)
}

/** Whether the admin turned photo scans on and gave the Vision slot a model; false on servers without them. */
export async function fetchPhotoScansEnabled(): Promise<boolean> {
  const response = await api('/api/v1/app-info')
  if (!response.ok) throw new ScanError('unknown')
  const info = (await response.json()) as AppInfoResponse
  return info.visionScan?.enabled === true
}
