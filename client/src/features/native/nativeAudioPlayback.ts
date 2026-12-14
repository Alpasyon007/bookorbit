import { nativePlugin } from './platform'

/** What the web player reports to the Android media session. Positions are on the whole book's timeline. */
export interface NativeAudioState {
  /** Stable per book: a change tells the system a different item is playing. */
  mediaId: string
  /** The listener wants playback running (play pressed and not paused), even while it buffers. */
  playing: boolean
  positionMs: number
  durationMs: number
  speed: number
  title: string
  artist: string
  album: string
  skipBackMs: number
  skipForwardMs: number
}

/** A transport request from the notification, lock screen, headset, Bluetooth or audio focus. */
export type NativeAudioCommand =
  { action: 'play' | 'pause' | 'skipBack' | 'skipForward' } | { action: 'seekTo'; positionMs: number } | { action: 'setSpeed'; speed: number }

interface ListenerHandle {
  remove: () => Promise<void> | void
}

interface AudioPlaybackPlugin {
  update(state: NativeAudioState): Promise<void>
  setArtwork(options: { mediaId: string; data: string | null }): Promise<void>
  stop(): Promise<void>
  ensureNotifications(): Promise<{ granted: boolean }>
  addListener(event: 'command', listener: (command: unknown) => void): Promise<ListenerHandle> | ListenerHandle
}

export interface NativeAudioPlayback {
  /** Starts or updates the session. Cheap enough to call on every state change, not on every frame. */
  update(state: NativeAudioState): void
  /** JPEG cover as base64, or null to clear it; shown only while `mediaId` is the item playing. */
  setArtwork(mediaId: string, base64Jpeg: string | null): void
  /**
   * Ends the session and its notification. With `graceMs`, an `update` within that time cancels the
   * stop, so moving on to the next book keeps the service in the foreground between the two.
   */
  stop(graceMs?: number): void
  /** Asks for the notification permission at most once per app run. Resolves whether notifications show. */
  ensureNotifications(): Promise<boolean>
  /** Subscribes to transport requests; returns the unsubscribe function. */
  onCommand(handler: (command: NativeAudioCommand) => void): () => void
}

const SIMPLE_ACTIONS = new Set(['play', 'pause', 'skipBack', 'skipForward'])

let pendingStop: ReturnType<typeof setTimeout> | null = null
let notificationsRequest: Promise<boolean> | null = null

function ignore(): void {}

function removeQuietly(handle: ListenerHandle): void {
  Promise.resolve()
    .then(() => handle.remove())
    .catch(ignore)
}

function cancelPendingStop(): void {
  if (pendingStop === null) return
  clearTimeout(pendingStop)
  pendingStop = null
}

/** Validates an event from the shell; anything unexpected is dropped rather than acted on. */
export function parseNativeAudioCommand(raw: unknown): NativeAudioCommand | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { action, positionMs, speed } = raw as Record<string, unknown>
  if (typeof action !== 'string') return null
  if (SIMPLE_ACTIONS.has(action)) return { action } as NativeAudioCommand
  if (action === 'seekTo' && typeof positionMs === 'number' && Number.isFinite(positionMs) && positionMs >= 0) {
    return { action, positionMs }
  }
  if (action === 'setSpeed' && typeof speed === 'number' && Number.isFinite(speed) && speed > 0) return { action, speed }
  return null
}

/** The Android shell's audio session, or null in a browser or a shell without the plugin. */
export function nativeAudioPlayback(): NativeAudioPlayback | null {
  const plugin = nativePlugin<AudioPlaybackPlugin>('AudioPlayback')
  if (!plugin) return null

  return {
    update(state) {
      cancelPendingStop()
      plugin.update(state).catch(ignore)
    },

    setArtwork(mediaId, base64Jpeg) {
      plugin.setArtwork({ mediaId, data: base64Jpeg }).catch(ignore)
    },

    stop(graceMs = 0) {
      cancelPendingStop()
      if (graceMs <= 0) {
        plugin.stop().catch(ignore)
        return
      }
      pendingStop = setTimeout(() => {
        pendingStop = null
        plugin.stop().catch(ignore)
      }, graceMs)
    },

    ensureNotifications() {
      notificationsRequest ??= plugin
        .ensureNotifications()
        .then((result) => result.granted === true)
        .catch(() => false)
      return notificationsRequest
    },

    onCommand(handler) {
      let removed = false
      let handle: ListenerHandle | null = null
      const listener = (raw: unknown) => {
        const command = parseNativeAudioCommand(raw)
        if (command && !removed) handler(command)
      }
      try {
        void Promise.resolve(plugin.addListener('command', listener))
          .then((resolved) => {
            handle = resolved
            if (removed) removeQuietly(resolved)
          })
          .catch(ignore)
      } catch {
        return ignore
      }
      return () => {
        removed = true
        if (handle) removeQuietly(handle)
      }
    },
  }
}

/** Test seam: forgets the per-run notification request and any pending stop. */
export function resetNativeAudioPlaybackForTests(): void {
  cancelPendingStop()
  notificationsRequest = null
}
