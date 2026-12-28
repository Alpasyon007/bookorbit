import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NativePlayerLoad, NativePlayerPlugin, NativePlayerState, NativeSleepTimer } from '@/features/native/player-plugin'
import { engineStateFor, resetNativeAudioQueueForTests, useNativeAudioQueue, type NativeBookDetails } from '../useNativeAudioQueue'

const BOOK_ID = 7
const NOW = 1_700_000_000_000

const files = [
  { assetId: 'a1', format: 'mp3', durationMs: 600_000, title: 'Part 1' },
  { assetId: 'a2', format: 'mp3', durationMs: 300_000, title: 'Part 2' },
  { assetId: 'a3', format: 'mp3', durationMs: 120_000 },
]

const details: NativeBookDetails = {
  fileId: 71,
  title: 'The Long Orbit',
  authors: ['Ada Vance'],
  narrators: ['Sam Reed'],
  seriesName: null,
  coverPath: '/api/v1/books/7/cover?size=display',
  chapters: [{ title: 'Launch', startMs: 0 }],
  skipBackMs: 15_000,
  skipForwardMs: 30_000,
  manifestRevision: 'manifest-rev-1',
  baseRevision: 4,
  syncProgress: true,
}

type Listener = (event: unknown) => void

function engineState(overrides: Partial<NativePlayerState> = {}): NativePlayerState {
  return {
    bookId: BOOK_ID,
    index: 0,
    positionMs: 0,
    durationMs: 600_000,
    playing: false,
    buffering: false,
    speed: 1,
    volume: 1,
    sleepRemainingMs: null,
    error: null,
    sampledAt: Date.now(),
    ...overrides,
  }
}

function fakeEngine() {
  const listeners = new Map<string, Listener[]>()
  const removed: string[] = []
  const calls = {
    load: vi.fn<(options: NativePlayerLoad) => Promise<NativePlayerState>>(async (options) =>
      engineState({ index: options.startIndex, positionMs: options.startPositionMs, playing: options.autoplay, speed: options.speed }),
    ),
    play: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    pause: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    seekTo: vi.fn<(options: { index: number; positionMs: number }) => Promise<void>>().mockResolvedValue(undefined),
    setSpeed: vi.fn<(options: { speed: number }) => Promise<void>>().mockResolvedValue(undefined),
    setVolume: vi.fn<(options: { volume: number }) => Promise<void>>().mockResolvedValue(undefined),
    setSkipIntervals: vi.fn<(options: { skipBackMs: number; skipForwardMs: number }) => Promise<void>>().mockResolvedValue(undefined),
    setSleepTimer: vi.fn<(options: { timer: NativeSleepTimer; rewindMs: number }) => Promise<void>>().mockResolvedValue(undefined),
    extendSleepTimer: vi.fn<(options: { addMs: number }) => Promise<void>>().mockResolvedValue(undefined),
    stop: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    getState: vi.fn<() => Promise<NativePlayerState>>(),
    ensureNotifications: vi.fn<() => Promise<{ granted: boolean }>>().mockResolvedValue({ granted: true }),
    addListener: vi.fn<(event: string, listener: Listener) => Promise<{ remove: () => Promise<void> }>>((event, listener) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener])
      return Promise.resolve({
        remove: async () => {
          removed.push(event)
        },
      })
    }),
  }
  function emit(event: string, payload: unknown) {
    for (const listener of listeners.get(event) ?? []) listener(payload)
  }
  return { plugin: calls as unknown as NativePlayerPlugin, calls, emit, removed }
}

function setup() {
  const engine = fakeEngine()
  const onFileEnd = vi.fn<(assetId: string) => void>()
  const onManifestStale = vi.fn<() => void>()
  const onProgressSaved = vi.fn<(revision: number) => void>()
  const queue = useNativeAudioQueue(BOOK_ID, files, onFileEnd, { plugin: engine.plugin, details: () => details, onManifestStale, onProgressSaved })
  return { ...engine, queue, onFileEnd, onManifestStale, onProgressSaved }
}

async function loaded() {
  const env = setup()
  env.queue.goToAsset('a1', 0)
  await flushPromises()
  return env
}

describe('useNativeAudioQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    resetNativeAudioQueueForTests()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('loads the book once, with the place, speed, volume and play request given before it was sent', async () => {
    const { queue, calls } = setup()

    queue.goToAsset('a2', 30)
    queue.setSpeed(1.5)
    queue.setVolume(0.8)
    queue.play()
    await flushPromises()

    expect(calls.load).toHaveBeenCalledOnce()
    expect(calls.load.mock.calls[0]![0]).toEqual({
      ...details,
      bookId: BOOK_ID,
      tracks: [
        { assetId: 'a1', url: '/api/v1/audiobooks/7/assets/a1/content', durationMs: 600_000, title: 'Part 1' },
        { assetId: 'a2', url: '/api/v1/audiobooks/7/assets/a2/content', durationMs: 300_000, title: 'Part 2' },
        { assetId: 'a3', url: '/api/v1/audiobooks/7/assets/a3/content', durationMs: 120_000, title: null },
      ],
      startIndex: 1,
      startPositionMs: 30_000,
      speed: 1.5,
      volume: 0.8,
      autoplay: true,
    })
    expect(calls.play).not.toHaveBeenCalled()
    expect(calls.setSpeed).not.toHaveBeenCalled()
    expect(calls.setVolume).not.toHaveBeenCalled()
    expect(calls.ensureNotifications).toHaveBeenCalledOnce()
    expect(queue.currentIndex.value).toBe(1)
    expect(queue.currentPosition.value).toBe(30)
    expect(queue.isPlaying.value).toBe(true)
  })

  it('asks for notification permission once per app run, before the first play', async () => {
    const first = await loaded()
    expect(first.calls.ensureNotifications).not.toHaveBeenCalled()

    first.queue.play()
    first.queue.pause()
    first.queue.play()
    const second = await loaded()
    second.queue.play()
    await flushPromises()

    expect(first.calls.ensureNotifications).toHaveBeenCalledOnce()
    expect(second.calls.ensureNotifications).not.toHaveBeenCalled()
    expect(first.calls.play).toHaveBeenCalledTimes(2)
  })

  it('follows state reports and extrapolates the position between them', async () => {
    const { queue, emit } = await loaded()

    emit('state', engineState({ playing: true, positionMs: 10_000, speed: 2, durationMs: 600_000 }))
    expect(queue.isPlaying.value).toBe(true)
    expect(queue.speed.value).toBe(2)
    expect(queue.position()).toBe(10)

    vi.setSystemTime(NOW + 1_500)
    expect(queue.position()).toBe(13)
    expect(queue.currentPosition.value).toBe(13)

    emit('state', engineState({ playing: true, buffering: true, positionMs: 14_000 }))
    vi.setSystemTime(NOW + 5_000)
    expect(queue.position()).toBe(14)

    emit('state', engineState({ playing: true, positionMs: 599_000, durationMs: 600_000 }))
    vi.setSystemTime(NOW + 60_000)
    expect(queue.position()).toBe(600)
  })

  it('drops reports sampled before a command was answered', async () => {
    const { queue, emit, calls } = await loaded()
    let answer: () => void = () => {}
    calls.seekTo.mockImplementationOnce(() => new Promise<void>((resolve) => (answer = resolve)))

    const before = Date.now()
    vi.setSystemTime(NOW + 100)
    queue.seek(100)
    await flushPromises()
    emit('state', engineState({ positionMs: 5_000, sampledAt: NOW + 200 }))
    expect(queue.currentPosition.value).toBe(100)

    answer()
    await flushPromises()
    emit('state', engineState({ positionMs: 6_000, sampledAt: before }))
    expect(queue.currentPosition.value).toBe(100)

    emit('state', engineState({ positionMs: 101_000, sampledAt: NOW + 300 }))
    expect(queue.currentPosition.value).toBe(101)
  })

  it('maps the transport to engine commands', async () => {
    const { queue, calls } = await loaded()

    queue.play()
    queue.seek(42)
    queue.activateIndex(2, 5)
    queue.prevFile()
    queue.nextFile()
    queue.setSpeed(1.25)
    queue.setVolume(0.5)
    queue.setSkipIntervals(10_000, 45_000)
    queue.pause()
    await flushPromises()

    expect(calls.play).toHaveBeenCalledOnce()
    expect(calls.seekTo.mock.calls.map(([target]) => target)).toEqual([
      { index: 0, positionMs: 42_000 },
      { index: 2, positionMs: 5_000 },
      { index: 1, positionMs: 0 },
      { index: 2, positionMs: 0 },
    ])
    expect(calls.setSpeed).toHaveBeenCalledWith({ speed: 1.25 })
    expect(calls.setVolume).toHaveBeenCalledWith({ volume: 0.5 })
    expect(calls.setSkipIntervals).toHaveBeenCalledWith({ skipBackMs: 10_000, skipForwardMs: 45_000 })
    expect(calls.pause).toHaveBeenCalledOnce()
    expect(queue.isPlaying.value).toBe(false)
  })

  it('follows track changes without reporting them, and reports only the end of the book', async () => {
    const { queue, emit, onFileEnd, calls } = await loaded()

    emit('trackChanged', { bookId: BOOK_ID, index: 1 })
    expect(queue.currentIndex.value).toBe(1)
    expect(queue.currentPosition.value).toBe(0)
    expect(queue.duration.value).toBe(300)
    expect(onFileEnd).not.toHaveBeenCalled()

    emit('ended', { bookId: 99 })
    expect(onFileEnd).not.toHaveBeenCalled()

    emit('ended', { bookId: BOOK_ID })
    expect(onFileEnd).toHaveBeenCalledExactlyOnceWith('a3')
    expect(queue.isPlaying.value).toBe(false)

    queue.play()
    await flushPromises()
    expect(calls.seekTo).toHaveBeenLastCalledWith({ index: 1, positionMs: 0 })
    expect(calls.play).toHaveBeenCalledOnce()
  })

  it('lets another book take over the engine and loads this one again on play', async () => {
    const { queue, emit, calls } = await loaded()
    emit('state', engineState({ playing: true, positionMs: 20_000 }))

    emit('state', engineState({ bookId: 12, playing: true, sampledAt: NOW + 10 }))
    expect(queue.isPlaying.value).toBe(false)

    queue.seek(25)
    await flushPromises()
    expect(calls.seekTo).not.toHaveBeenCalled()

    queue.play()
    await flushPromises()
    expect(calls.load).toHaveBeenCalledTimes(2)
    expect(calls.load.mock.calls[1]![0]).toMatchObject({ startIndex: 0, startPositionMs: 25_000, autoplay: true })
  })

  it('takes the book back when the engine returns to it', async () => {
    const { queue, emit } = await loaded()
    emit('state', engineState({ bookId: 12, sampledAt: NOW + 10 }))

    emit('state', engineState({ index: 2, positionMs: 7_000, playing: true, sampledAt: NOW + 20 }))

    expect(queue.isPlaying.value).toBe(true)
    expect(queue.currentIndex.value).toBe(2)
    expect(queue.currentPosition.value).toBe(7)
  })

  it('adopts a book the engine already plays without loading it', async () => {
    const { queue, calls, emit } = setup()

    queue.adopt(engineState({ index: 1, positionMs: 90_000, durationMs: 300_000, playing: true, speed: 1.5, sleepRemainingMs: 60_000 }))
    queue.seek(95)
    await flushPromises()

    expect(calls.load).not.toHaveBeenCalled()
    expect(calls.seekTo).toHaveBeenCalledExactlyOnceWith({ index: 1, positionMs: 95_000 })
    expect(queue.isPlaying.value).toBe(true)
    expect(queue.speed.value).toBe(1.5)
    expect(queue.sleepRemainingMs.value).toBe(60_000)

    emit('trackChanged', { bookId: BOOK_ID, index: 2 })
    expect(queue.currentIndex.value).toBe(2)
  })

  it('shows a load failure and retries the load on play', async () => {
    const { queue, calls } = setup()
    calls.load.mockRejectedValueOnce(new Error('Not downloaded and the server is unreachable'))

    queue.goToAsset('a1', 0)
    await flushPromises()
    expect(queue.loadError.value).toBe('Not downloaded and the server is unreachable')

    queue.play()
    await flushPromises()
    expect(calls.load).toHaveBeenCalledTimes(2)
    expect(calls.load.mock.calls[1]![0].autoplay).toBe(true)
  })

  it('drives the sleep timer and hands manifest and progress events to the view', async () => {
    const { queue, calls, emit, onManifestStale, onProgressSaved } = await loaded()

    queue.setSleepTimer({ mode: 'duration', durationMs: 900_000 }, 10_000)
    expect(queue.sleepRemainingMs.value).toBe(900_000)
    queue.extendSleepTimer(60_000)
    expect(queue.sleepRemainingMs.value).toBe(960_000)
    await flushPromises()
    expect(calls.setSleepTimer).toHaveBeenCalledWith({ timer: { mode: 'duration', durationMs: 900_000 }, rewindMs: 10_000 })
    expect(calls.extendSleepTimer).toHaveBeenCalledWith({ addMs: 60_000 })

    emit('sleepTimerFired', { bookId: BOOK_ID })
    expect(queue.sleepRemainingMs.value).toBeNull()

    emit('manifestStale', { bookId: 12 })
    emit('manifestStale', { bookId: BOOK_ID })
    emit('progressSaved', { bookId: BOOK_ID, revision: 9, capturedAt: '2026-12-14T10:00:00.000Z' })
    expect(onManifestStale).toHaveBeenCalledOnce()
    expect(onProgressSaved).toHaveBeenCalledExactlyOnceWith(9)
  })

  it('loads again at the current place on reload', async () => {
    const { queue, calls, emit } = await loaded()
    emit('state', engineState({ index: 1, positionMs: 50_000, playing: true }))
    vi.setSystemTime(NOW + 2_000)

    queue.reload()
    await flushPromises()

    expect(calls.load).toHaveBeenCalledTimes(2)
    expect(calls.load.mock.calls[1]![0]).toMatchObject({ startIndex: 1, startPositionMs: 52_000, autoplay: true })
  })

  it('keeps playing when destroyed, and stops only on stop', async () => {
    const first = await loaded()
    first.queue.destroy()
    await flushPromises()
    expect(first.calls.stop).not.toHaveBeenCalled()
    expect(first.removed).toHaveLength(6)
    first.emit('ended', { bookId: BOOK_ID })
    expect(first.onFileEnd).not.toHaveBeenCalled()

    const second = await loaded()
    second.queue.stop()
    await flushPromises()
    expect(second.calls.stop).toHaveBeenCalledOnce()
    expect(second.removed).toHaveLength(6)
  })

  it('does not stop a book it never loaded', async () => {
    const { queue, calls } = setup()
    queue.stop()
    await flushPromises()
    expect(calls.stop).not.toHaveBeenCalled()
  })
})

describe('engineStateFor', () => {
  it('returns the state only when the engine holds this book at a known track', async () => {
    const { plugin, calls } = fakeEngine()

    calls.getState.mockResolvedValueOnce(engineState({ index: 1 }))
    expect(await engineStateFor(plugin, BOOK_ID, 3)).toMatchObject({ bookId: BOOK_ID, index: 1 })

    calls.getState.mockResolvedValueOnce(engineState({ bookId: 12 }))
    expect(await engineStateFor(plugin, BOOK_ID, 3)).toBeNull()

    calls.getState.mockResolvedValueOnce(engineState({ index: 3 }))
    expect(await engineStateFor(plugin, BOOK_ID, 3)).toBeNull()

    calls.getState.mockRejectedValueOnce(new Error('not ready'))
    expect(await engineStateFor(plugin, BOOK_ID, 3)).toBeNull()
  })
})
