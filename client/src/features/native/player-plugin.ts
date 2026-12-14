import { nativePlugin } from './platform'

/**
 * The Android app's audiobook engine: ExoPlayer in a Media3 media library service. It keeps playing
 * with the screen off or the app closed, plays downloaded tracks from disk, owns the media session,
 * Android Auto, the sleep timer and progress sync. The audiobook view drives it and mirrors its state.
 */
export const NATIVE_PLAYER_PLUGIN = 'BookOrbitPlayer'

export interface NativePlayerTrack {
  assetId: string
  /** Same-origin path, e.g. `/api/v1/audiobooks/2/assets/abc/content`; native serves downloads from disk. */
  url: string
  durationMs: number | null
  title: string | null
}

export interface NativePlayerChapter {
  title: string
  /** On the whole book's timeline. */
  startMs: number
}

export interface NativePlayerLoad {
  bookId: number
  fileId: number
  title: string
  authors: string[]
  narrators: string[]
  seriesName: string | null
  /** Same-origin cover path for the notification, lock screen, Auto and the widget, or null. */
  coverPath: string | null
  tracks: NativePlayerTrack[]
  chapters: NativePlayerChapter[]
  startIndex: number
  startPositionMs: number
  speed: number
  volume: number
  skipBackMs: number
  skipForwardMs: number
  autoplay: boolean
  /** Progress sync: the engine writes the place itself while it plays this book. */
  manifestRevision: string
  baseRevision: number | null
  /** False when tracking is off for this book (the view's setting); the engine then never writes. */
  syncProgress: boolean
}

export type NativeSleepTimer = { mode: 'off' } | { mode: 'duration'; durationMs: number } | { mode: 'endOfChapter'; chapterEndMs: number }

export interface NativePlayerState {
  /** Null when nothing is loaded. */
  bookId: number | null
  index: number
  /** Inside the current track. */
  positionMs: number
  /** Of the current track; null until known. */
  durationMs: number | null
  playing: boolean
  buffering: boolean
  speed: number
  volume: number
  /** Milliseconds left on the sleep timer, null when off; -1 while waiting for the end of a chapter. */
  sleepRemainingMs: number | null
  /** A playback error of the current track, or null. */
  error: string | null
  /** `Date.now()` on the native side when this state was taken, for extrapolating the position. */
  sampledAt: number
}

export interface NativePlayerPlugin {
  load(options: NativePlayerLoad): Promise<NativePlayerState>
  play(): Promise<void>
  pause(): Promise<void>
  seekTo(options: { index: number; positionMs: number }): Promise<void>
  setSpeed(options: { speed: number }): Promise<void>
  setVolume(options: { volume: number }): Promise<void>
  setSkipIntervals(options: { skipBackMs: number; skipForwardMs: number }): Promise<void>
  /** `rewindMs` is played back again when the timer stops playback (0 for none). */
  setSleepTimer(options: { timer: NativeSleepTimer; rewindMs: number }): Promise<void>
  /** Extends a running duration timer, e.g. on a shake. */
  extendSleepTimer(options: { addMs: number }): Promise<void>
  /** Stops playback, sends the place and releases the book. */
  stop(): Promise<void>
  getState(): Promise<NativePlayerState>
  /** Asks for notification permission so the player notification can show (Android 13+). */
  ensureNotifications(): Promise<{ granted: boolean }>
  /** About 1 per second while playing and on every change. */
  addListener(event: 'state', listener: (state: NativePlayerState) => void): Promise<{ remove(): Promise<void> }>
  /** The current track finished and the engine moved on by itself; `index` is the new track. */
  addListener(event: 'trackChanged', listener: (event: { bookId: number; index: number }) => void): Promise<{ remove(): Promise<void> }>
  /** The last track finished. */
  addListener(event: 'ended', listener: (event: { bookId: number }) => void): Promise<{ remove(): Promise<void> }>
  addListener(event: 'sleepTimerFired', listener: (event: { bookId: number }) => void): Promise<{ remove(): Promise<void> }>
  /** The server refused a place because the manifest changed (HTTP 412); reload the manifest and `load` again. */
  addListener(event: 'manifestStale', listener: (event: { bookId: number }) => void): Promise<{ remove(): Promise<void> }>
  /** Each successful write: the server's state, so the view can show the latest revision. */
  addListener(
    event: 'progressSaved',
    listener: (event: { bookId: number; revision: number; capturedAt: string }) => void,
  ): Promise<{ remove(): Promise<void> }>
}

export function nativePlayer(): NativePlayerPlugin | undefined {
  return nativePlugin<NativePlayerPlugin>(NATIVE_PLAYER_PLUGIN)
}
