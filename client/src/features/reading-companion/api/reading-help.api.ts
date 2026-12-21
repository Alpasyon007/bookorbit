import {
  READING_HELP_ERROR_CODES,
  READING_HELP_PASSAGE_TOKENS,
  type AppInfoResponse,
  type ReadingHelpErrorCode,
  type ReadingHelpEvent,
  type ReadingHelpRequest,
} from '@bookorbit/types'

import { api, NetworkError } from '@/lib/api'
import { readEventStream } from '@/lib/event-stream'

/**
 * Codes the companion can show. Besides the server's own: `UNAVAILABLE` (the server has no reading
 * help), `APP_ONLY` (App Attest turned the browser away), `RATE_LIMITED` (the route's throttle),
 * `NETWORK`, and `INCOMPLETE` (the stream ended without `done` or `error`).
 */
export type CompanionErrorCode = ReadingHelpErrorCode | 'UNAVAILABLE' | 'APP_ONLY' | 'RATE_LIMITED' | 'NETWORK' | 'INCOMPLETE'

export class ReadingHelpError extends Error {
  constructor(
    readonly code: CompanionErrorCode,
    message: string,
    readonly status: number | null = null,
  ) {
    super(message)
    this.name = 'ReadingHelpError'
  }
}

export interface ReadingHelpServerInfo {
  /** The server knows reading help at all. */
  supported: boolean
  /** An admin turned it on and the Fast slot has a model. */
  enabled: boolean
  /** The Careful slot has a model, so "Ask more carefully" can be offered. */
  careful: boolean
  passageTokens: number
}

export interface ReadingHelpAnswer {
  text: string
  cached: boolean
  careful: boolean
}

export interface StreamOptions {
  signal?: AbortSignal
  onDelta?: (text: string) => void
}

const KNOWN_CODES = new Set<string>(READING_HELP_ERROR_CODES)

export async function fetchReadingHelpInfo(signal?: AbortSignal): Promise<ReadingHelpServerInfo> {
  const response = await api('/api/v1/app-info', { signal })
  if (!response.ok) throw new ReadingHelpError('UNAVAILABLE', `app-info answered ${response.status}`, response.status)
  const data = (await response.json()) as AppInfoResponse
  const info = data.readingHelp
  if (!info) return { supported: false, enabled: false, careful: false, passageTokens: READING_HELP_PASSAGE_TOKENS }
  return {
    supported: true,
    enabled: info.enabled === true,
    careful: info.careful === true,
    passageTokens: typeof info.passageTokens === 'number' && info.passageTokens > 0 ? info.passageTokens : READING_HELP_PASSAGE_TOKENS,
  }
}

/**
 * Asks for one answer and follows its stream, handing each `delta` to `onDelta`. Resolves with the
 * whole answer from `done`; rejects with a `ReadingHelpError` for a refusal before the stream starts
 * or an `error` event in it, and with the `AbortError` when `signal` aborts.
 */
export async function streamReadingHelp(request: ReadingHelpRequest, options: StreamOptions = {}): Promise<ReadingHelpAnswer> {
  const { signal, onDelta } = options
  let response: Response
  try {
    response = await api('/api/v1/bookorbitpp/reading-help', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(request),
      signal,
    })
  } catch (error) {
    if (error instanceof NetworkError) throw new ReadingHelpError('NETWORK', error.message)
    throw error
  }
  if (!response.ok) throw await errorFromResponse(response)
  if (!response.body) throw new ReadingHelpError('READING_HELP_PROVIDER', 'The answer had no body', response.status)

  // Asserted rather than annotated: assignments happen in the callback, where narrowing cannot see them.
  let answer = null as ReadingHelpAnswer | null
  let failure = null as ReadingHelpError | null
  await readEventStream<ReadingHelpEvent>(
    response.body,
    (event) => {
      if (answer || failure) return
      if (event.type === 'delta' && typeof event.text === 'string') onDelta?.(event.text)
      else if (event.type === 'done') answer = { text: event.text, cached: event.cached === true, careful: event.careful === true }
      else if (event.type === 'error') failure = new ReadingHelpError(knownCode(event.errorCode), event.message)
    },
    signal,
  )
  if (signal?.aborted) throw new DOMException('The answer was cancelled', 'AbortError')
  if (failure) throw failure
  if (!answer) throw new ReadingHelpError('INCOMPLETE', 'The answer stopped before it finished')
  return answer
}

async function errorFromResponse(response: Response): Promise<ReadingHelpError> {
  let body: { errorCode?: unknown; message?: unknown } = {}
  try {
    body = (await response.json()) as typeof body
  } catch {
    body = {}
  }
  const message = typeof body.message === 'string' ? body.message : `Reading help answered ${response.status}`
  const code = typeof body.errorCode === 'string' ? body.errorCode : null
  if (code?.startsWith('APP_ATTEST_')) return new ReadingHelpError('APP_ONLY', message, response.status)
  if (code) return new ReadingHelpError(knownCode(code), message, response.status)
  if (response.status === 404) return new ReadingHelpError('UNAVAILABLE', message, response.status)
  if (response.status === 429) return new ReadingHelpError('RATE_LIMITED', message, response.status)
  return new ReadingHelpError('READING_HELP_PROVIDER', message, response.status)
}

/** A code this client does not know reads as a provider failure, as the contract asks. */
function knownCode(code: unknown): ReadingHelpErrorCode {
  return typeof code === 'string' && KNOWN_CODES.has(code) ? (code as ReadingHelpErrorCode) : 'READING_HELP_PROVIDER'
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException ? error.name === 'AbortError' : error instanceof Error && error.name === 'AbortError'
}
