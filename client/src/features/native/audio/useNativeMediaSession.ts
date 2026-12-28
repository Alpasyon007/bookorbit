import { computed, onUnmounted, watch } from 'vue'
import { nativeAudioPlayback, type NativeAudioCommand, type NativeAudioState } from '@/features/native/nativeAudioPlayback'

/** Re-sent while playing even without a seek, so the system clock's extrapolation cannot drift far. */
const RESYNC_INTERVAL_MS = 15_000
/** A jump this far from where extrapolation puts the playhead is a seek the session must hear about. */
const SEEK_TOLERANCE_MS = 1_500
/** Long enough for the next book in Up Next to load its manifest and report itself. */
const NEXT_BOOK_GRACE_MS = 20_000

export type NativeSessionState = Omit<NativeAudioState, 'positionMs' | 'mediaId'>

export interface NativeMediaSessionOptions {
  /** Identifies the book to the system; artwork and state are matched on it. */
  mediaId: string
  /** Null until the player can report anything, for example while the manifest loads. */
  state: () => NativeSessionState | null
  positionMs: () => number
  onCommand: (command: NativeAudioCommand) => void
}

export interface NativeMediaSession {
  /** True inside the Android shell. */
  active: boolean
  /** Sends the cover behind a blob URL to the system controls. */
  setArtworkFromUrl: (url: string) => Promise<void>
  /** Keeps the system session through the next unmount, for a hand-over to the next book. */
  keepAliveForNextBook: () => void
}

export interface SentPosition {
  positionMs: number
  at: number
  playing: boolean
  speed: number
}

/** Whether the session's extrapolated position has fallen out of step with the player's. */
export function needsPositionSync(sent: SentPosition | null, positionMs: number, now: number): boolean {
  if (!sent) return true
  const elapsed = now - sent.at
  if (!sent.playing) return Math.abs(positionMs - sent.positionMs) > 250
  if (elapsed >= RESYNC_INTERVAL_MS) return true
  const expected = sent.positionMs + elapsed * sent.speed
  return Math.abs(positionMs - expected) > SEEK_TOLERANCE_MS
}

/** Reads a blob URL (the cover artwork the web media session uses) as base64 for the shell. */
export async function blobUrlToBase64(url: string): Promise<string | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    }
    return btoa(binary)
  } catch {
    return null
  }
}

/**
 * Mirrors the audiobook player into the Android shell's media session (notification, lock screen,
 * headset and Bluetooth controls, audio focus) and routes the shell's transport requests back.
 * A no-op in a browser.
 */
export function useNativeMediaSession(options: NativeMediaSessionOptions): NativeMediaSession {
  const native = nativeAudioPlayback()
  if (!native) return { active: false, setArtworkFromUrl: async () => {}, keepAliveForNextBook: () => {} }
  const session = native

  const { mediaId } = options
  let sent: SentPosition | null = null
  let sentStateKey = ''
  let artwork: string | null = null
  let notificationsAsked = false
  let stopGraceMs = 0
  const state = computed(options.state)

  function push(current: NativeSessionState) {
    const positionMs = Math.max(0, Math.round(options.positionMs()))
    const first = sent === null
    session.update({ ...current, mediaId, positionMs })
    sent = { positionMs, at: Date.now(), playing: current.playing, speed: current.speed }
    sentStateKey = JSON.stringify(current)
    // The shell drops artwork when a previous book's session ends, which can land after it arrived.
    if (first && artwork) session.setArtwork(mediaId, artwork)
    if (current.playing && !notificationsAsked) {
      notificationsAsked = true
      void session.ensureNotifications()
    }
  }

  const stopStateWatch = watch(
    state,
    (current) => {
      if (current && JSON.stringify(current) !== sentStateKey) push(current)
    },
    { immediate: true },
  )

  const stopPositionWatch = watch(options.positionMs, (positionMs) => {
    const current = state.value
    if (current && needsPositionSync(sent, positionMs, Date.now())) push(current)
  })

  const unsubscribe = session.onCommand(options.onCommand)

  async function setArtworkFromUrl(url: string) {
    const data = await blobUrlToBase64(url)
    if (!data) return
    artwork = data
    session.setArtwork(mediaId, data)
  }

  function keepAliveForNextBook() {
    stopGraceMs = NEXT_BOOK_GRACE_MS
  }

  onUnmounted(() => {
    stopStateWatch()
    stopPositionWatch()
    unsubscribe()
    session.stop(stopGraceMs)
  })

  return { active: true, setArtworkFromUrl, keepAliveForNextBook }
}
