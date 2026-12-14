const CLOCK_OFFSET_KEY = 'bookorbitpp.offline.serverClockOffsetMs'

/** `api()` rethrows a request that never reached the server as `NetworkError`; a bare fetch throws `TypeError`. */
export function isNetworkFailure(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof Error && error.name === 'NetworkError')
}

/** Answers that say the server could not handle the request now, so it is worth sending again later. */
export function isServerUnavailable(status: number | undefined): boolean {
  return typeof status === 'number' && (status >= 500 || status === 408 || status === 429)
}

/**
 * An answer from the device's stored copy rather than the server: the app's proxy marks one with
 * `X-BookOrbitPP-Offline`, the browser's offline cache with `X-BookOrbit-Offline`. It says nothing
 * about what the server holds now.
 */
export function isOfflineAnswer(response: Response | null | undefined): boolean {
  const headers = response?.headers
  if (!headers || typeof headers.get !== 'function') return false
  return headers.get('X-BookOrbitPP-Offline') === '1' || headers.get('X-BookOrbit-Offline') === '1'
}

/** A write that should wait for the connection instead of being dropped. */
export function shouldQueue(result: { error?: unknown; response?: Response | null }): boolean {
  if (result.error !== undefined) return isNetworkFailure(result.error)
  return isServerUnavailable(result.response?.status) || isOfflineAnswer(result.response)
}

/** Keeps the gap between this device's clock and the server's, read from a response's `Date`. */
export function noteServerDate(response: Response | null | undefined): void {
  const header = response?.headers?.get?.('Date')
  const serverTime = header ? Date.parse(header) : NaN
  if (!Number.isFinite(serverTime)) return
  try {
    localStorage.setItem(CLOCK_OFFSET_KEY, String(serverTime - Date.now()))
  } catch {
    // Without storage, offline writes carry this device's clock.
  }
}

/** Now on the server's clock as far as this device knows it; positions saved offline are stamped with it. */
export function serverNowIso(): string {
  let offset = 0
  try {
    const stored = Number(localStorage.getItem(CLOCK_OFFSET_KEY))
    if (Number.isFinite(stored)) offset = stored
  } catch {
    offset = 0
  }
  return new Date(Date.now() + offset).toISOString()
}
