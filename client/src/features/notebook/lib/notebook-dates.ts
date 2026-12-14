function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

/**
 * The zone the reader's days are counted in: their account setting when it is a real zone, else the
 * device's own. Sent with each day-based request so the server and this page agree on what "today" is.
 */
export function resolveNotebookTimeZone(setting: string | null | undefined): string {
  const configured = setting?.trim()
  if (configured && isValidTimeZone(configured)) return configured
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone
  return device && isValidTimeZone(device) ? device : 'UTC'
}

/** The `YYYY-MM-DD` calendar day an instant falls on in a zone. */
export function dateKeyIn(value: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

/** A `YYYY-MM-DD` day as a local date at midnight; days carry no zone, so they are never shifted. */
export function dateFromKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number) as [number, number, number]
  return new Date(year, month - 1, day)
}

/** `h:mm:ss` or `m:ss` for an audiobook position. */
export function formatAudioPosition(totalSeconds: number): string {
  const whole = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor((whole % 3600) / 60)
  const seconds = whole % 60
  const mm = hours > 0 ? String(minutes).padStart(2, '0') : String(minutes)
  const ss = String(seconds).padStart(2, '0')
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`
}
