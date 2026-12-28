import { ref } from 'vue'
import { isBundledApp } from '@/features/native/net/server-origin'
import {
  nativePlayer,
  type NativePlayerLoad,
  type NativePlayerPlugin,
  type NativePlayerState,
  type NativeSleepTimer,
} from '@/features/native/player-plugin'
import { audiobookAssetUrl } from '@/features/offline/lib/offline-urls'
import type { AudioFile } from '@/features/reader/audiobook/composables/useAudioQueue'

export interface NativeAudioFile extends AudioFile {
  title?: string | null
}

/** What the engine needs about the book besides its tracks and the place; read each time a load is sent. */
export type NativeBookDetails = Pick<
  NativePlayerLoad,
  | 'fileId'
  | 'title'
  | 'authors'
  | 'narrators'
  | 'seriesName'
  | 'coverPath'
  | 'chapters'
  | 'skipBackMs'
  | 'skipForwardMs'
  | 'manifestRevision'
  | 'baseRevision'
  | 'syncProgress'
>

export interface NativeQueueOptions {
  plugin: NativePlayerPlugin
  details: () => NativeBookDetails
  onManifestStale?: () => void
  onProgressSaved?: (revision: number) => void
}

interface ListenerHandle {
  remove(): Promise<void>
}

/**
 * idle: nothing loaded by this view (or the load failed); queued: a load waits in the command chain
 * and still takes the latest place, speed and play request; loading: sent, not answered; owned: the
 * engine plays this book for this view; released: the engine moved on to another book or stopped.
 */
type Phase = 'idle' | 'queued' | 'loading' | 'owned' | 'released'

const LOAD_ERROR = 'Failed to load audio file'

let notificationsAsked = false

function ignore(): void {}

/** The Android app's engine, or null in a browser (and in an app build without the plugin), where Howler plays in the page. */
export function audioEngine(): NativePlayerPlugin | null {
  return isBundledApp() ? (nativePlayer() ?? null) : null
}

/** The engine's state when it already holds this book (started from Android Auto, the widget or an earlier visit). */
export async function engineStateFor(plugin: NativePlayerPlugin, bookId: number, trackCount: number): Promise<NativePlayerState | null> {
  try {
    const state = await plugin.getState()
    return state.bookId === bookId && state.index >= 0 && state.index < trackCount ? state : null
  } catch {
    return null
  }
}

/**
 * The audiobook queue backed by the app's native engine, with the API `useAudioQueue` returns. The
 * engine advances tracks itself, so `onFileEnd` only hears about the end of the book. `destroy` only
 * detaches: playback goes on after the view closes; `stop` ends it.
 */
export function useNativeAudioQueue(bookId: number, files: NativeAudioFile[], onFileEnd: (assetId: string) => void, options: NativeQueueOptions) {
  const { plugin } = options
  const currentIndex = ref(0)
  const isPlaying = ref(false)
  const currentPosition = ref(0)
  const duration = ref((files[0]?.durationMs ?? 0) / 1000)
  const loadError = ref<string | null>(null)
  const speed = ref(1)
  const sleepRemainingMs = ref<number | null>(null)

  let phase: Phase = 'idle'
  let volume = 1
  let wantPlay = false
  let buffering = false
  let atEnd = false
  let destroyed = false
  let trackDurationMs: number | null = null
  // The playhead at `sampledAt`; between engine reports the position is extrapolated from it.
  let sampleMs = 0
  let sampledAt = Date.now()
  let ownedSince = 0
  let inFlight = 0
  let lastCommandAt = 0
  let chain: Promise<unknown> = Promise.resolve()
  const subscriptions: Promise<ListenerHandle | null>[] = []

  function drives(): boolean {
    return phase === 'owned' || phase === 'loading'
  }

  function fileDurationMs(index: number): number | null {
    return files[index]?.durationMs ?? null
  }

  function setPlace(index: number, positionMs: number, at = Date.now()) {
    if (index !== currentIndex.value) trackDurationMs = null
    currentIndex.value = index
    sampleMs = Math.max(0, positionMs)
    sampledAt = at
    currentPosition.value = sampleMs / 1000
    duration.value = (trackDurationMs ?? fileDurationMs(index) ?? 0) / 1000
  }

  /** Commands run one after another, so a load always lands before the play or seek that follows it. */
  function run(command: () => Promise<unknown>) {
    inFlight++
    lastCommandAt = Date.now()
    chain = chain
      .then(command)
      .catch(ignore)
      .finally(() => {
        inFlight--
      })
  }

  function askNotifications() {
    if (notificationsAsked) return
    notificationsAsked = true
    void plugin.ensureNotifications().catch(ignore)
  }

  function apply(state: NativePlayerState, force = false) {
    if (destroyed) return
    if (state.bookId !== bookId) {
      if (phase === 'owned' && state.sampledAt >= ownedSince) {
        phase = 'released'
        isPlaying.value = false
        wantPlay = false
        buffering = false
        sleepRemainingMs.value = null
      }
      return
    }
    // The engine came back to this book from elsewhere, e.g. Android Auto.
    if (phase === 'released' && state.index >= 0 && state.index < files.length) {
      adopt(state)
      return
    }
    if (phase !== 'owned') return
    // A report sampled before a command was answered still shows the old place.
    if (!force && (inFlight > 0 || state.sampledAt < lastCommandAt)) return
    isPlaying.value = state.playing
    wantPlay = state.playing
    buffering = state.buffering
    speed.value = state.speed
    sleepRemainingMs.value = state.sleepRemainingMs
    loadError.value = state.error
    const index = Math.max(0, Math.min(state.index, files.length - 1))
    currentIndex.value = index
    trackDurationMs = state.durationMs
    setPlace(index, state.positionMs, state.sampledAt)
  }

  function adopt(state: NativePlayerState) {
    phase = 'owned'
    ownedSince = state.sampledAt
    atEnd = false
    apply(state, true)
  }

  function buildLoad(autoplay: boolean): NativePlayerLoad {
    return {
      ...options.details(),
      bookId,
      tracks: files.map((file) => ({
        assetId: file.assetId,
        url: audiobookAssetUrl(bookId, file.assetId),
        durationMs: file.durationMs,
        title: file.title ?? null,
      })),
      startIndex: currentIndex.value,
      startPositionMs: Math.round(sampleMs),
      speed: speed.value,
      volume,
      autoplay,
    }
  }

  async function sendLoad() {
    if (destroyed) {
      phase = 'idle'
      return
    }
    phase = 'loading'
    atEnd = false
    const autoplay = wantPlay
    if (autoplay) askNotifications()
    try {
      const state = await plugin.load(buildLoad(autoplay))
      if (destroyed) return
      adopt(state)
    } catch (error) {
      if (destroyed) return
      phase = 'idle'
      wantPlay = false
      isPlaying.value = false
      loadError.value = error instanceof Error && error.message ? error.message : LOAD_ERROR
    }
  }

  function requestLoad() {
    if (phase === 'queued') return
    phase = 'queued'
    run(sendLoad)
  }

  function position(): number {
    if (phase === 'owned' && isPlaying.value && !buffering) {
      let ms = sampleMs + Math.max(0, Date.now() - sampledAt) * speed.value
      const limit = trackDurationMs ?? fileDurationMs(currentIndex.value)
      if (limit !== null && limit > 0) ms = Math.min(ms, limit)
      currentPosition.value = ms / 1000
    }
    return currentPosition.value
  }

  function rebase() {
    setPlace(currentIndex.value, position() * 1000)
  }

  function seekEngine() {
    const target = { index: currentIndex.value, positionMs: Math.round(sampleMs) }
    run(() => plugin.seekTo(target))
  }

  function activateIndex(index: number, positionSeconds = 0) {
    const clamped = Math.max(0, Math.min(index, files.length - 1))
    atEnd = false
    loadError.value = null
    setPlace(clamped, positionSeconds * 1000)
    if (drives()) seekEngine()
    else if (phase === 'idle') requestLoad()
  }

  function play() {
    rebase()
    wantPlay = true
    isPlaying.value = true
    // Nothing is extrapolated until the engine reports that it plays.
    buffering = true
    if (!drives()) {
      if (phase !== 'queued') requestLoad()
      return
    }
    askNotifications()
    if (atEnd) {
      atEnd = false
      setPlace(currentIndex.value, 0)
      seekEngine()
    }
    run(() => plugin.play())
  }

  function pause() {
    rebase()
    wantPlay = false
    isPlaying.value = false
    if (drives()) run(() => plugin.pause())
  }

  function seek(seconds: number) {
    const fileMs = fileDurationMs(currentIndex.value)
    const upper = duration.value || (fileMs !== null ? fileMs / 1000 : Infinity)
    atEnd = false
    setPlace(currentIndex.value, Math.max(0, Math.min(seconds, upper)) * 1000)
    if (drives()) seekEngine()
  }

  function setSpeed(rate: number) {
    rebase()
    speed.value = rate
    if (drives()) run(() => plugin.setSpeed({ speed: rate }))
  }

  function setVolume(vol: number) {
    volume = vol
    if (drives()) run(() => plugin.setVolume({ volume: vol }))
  }

  function setSkipIntervals(skipBackMs: number, skipForwardMs: number) {
    if (drives()) run(() => plugin.setSkipIntervals({ skipBackMs, skipForwardMs }))
  }

  function setSleepTimer(timer: NativeSleepTimer, rewindMs: number) {
    if (!drives()) return
    sleepRemainingMs.value = timer.mode === 'off' ? null : timer.mode === 'duration' ? timer.durationMs : -1
    run(() => plugin.setSleepTimer({ timer, rewindMs }))
  }

  function extendSleepTimer(addMs: number) {
    const left = sleepRemainingMs.value
    if (!drives() || left === null || left <= 0) return
    sleepRemainingMs.value = left + addMs
    run(() => plugin.extendSleepTimer({ addMs }))
  }

  function goToAsset(assetId: string, positionSeconds = 0) {
    const idx = files.findIndex((f) => f.assetId === assetId)
    if (idx === -1) return
    activateIndex(idx, positionSeconds)
  }

  function nextFile() {
    if (currentIndex.value < files.length - 1) activateIndex(currentIndex.value + 1, 0)
  }

  function prevFile() {
    if (currentIndex.value > 0) activateIndex(currentIndex.value - 1, 0)
  }

  /** Loads the book again at the current place, e.g. after the manifest changed or tracking was turned on. */
  function reload() {
    if (!drives()) return
    rebase()
    wantPlay = isPlaying.value
    phase = 'idle'
    requestLoad()
  }

  /** Leaves the view while the engine keeps playing. */
  function destroy() {
    if (destroyed) return
    destroyed = true
    for (const subscription of subscriptions) {
      void subscription.then((handle) => handle?.remove()).catch(ignore)
    }
    subscriptions.length = 0
  }

  /** Stops playback, sends the place and releases the book, when this view still drives the engine. */
  function stop() {
    wantPlay = false
    isPlaying.value = false
    if (drives()) run(() => plugin.stop())
    phase = 'idle'
    destroy()
  }

  function subscribe(register: () => Promise<ListenerHandle>) {
    try {
      subscriptions.push(register().catch(() => null))
    } catch {
      // The engine cannot report; commands still work.
    }
  }

  function ours(event: { bookId: number }): boolean {
    return !destroyed && phase === 'owned' && event.bookId === bookId
  }

  subscribe(() => plugin.addListener('state', (state) => apply(state)))
  subscribe(() =>
    plugin.addListener('trackChanged', (event) => {
      if (!ours(event)) return
      atEnd = false
      setPlace(Math.max(0, Math.min(event.index, files.length - 1)), 0)
    }),
  )
  subscribe(() =>
    plugin.addListener('ended', (event) => {
      if (!ours(event)) return
      wantPlay = false
      isPlaying.value = false
      atEnd = true
      const last = files[files.length - 1]
      if (last) onFileEnd(last.assetId)
    }),
  )
  subscribe(() =>
    plugin.addListener('sleepTimerFired', (event) => {
      if (ours(event)) sleepRemainingMs.value = null
    }),
  )
  subscribe(() =>
    plugin.addListener('manifestStale', (event) => {
      if (!destroyed && event.bookId === bookId) options.onManifestStale?.()
    }),
  )
  subscribe(() =>
    plugin.addListener('progressSaved', (event) => {
      if (!destroyed && event.bookId === bookId) options.onProgressSaved?.(event.revision)
    }),
  )

  return {
    currentIndex,
    isPlaying,
    currentPosition,
    duration,
    loadError,
    speed,
    sleepRemainingMs,
    files,
    activateIndex,
    play,
    pause,
    seek,
    position,
    setSpeed,
    setVolume,
    setSkipIntervals,
    setSleepTimer,
    extendSleepTimer,
    goToAsset,
    nextFile,
    prevFile,
    adopt,
    reload,
    destroy,
    stop,
  }
}

export type NativeAudioQueue = ReturnType<typeof useNativeAudioQueue>

/** Test seam: forgets that notification permission was asked this run. */
export function resetNativeAudioQueueForTests(): void {
  notificationsAsked = false
}
