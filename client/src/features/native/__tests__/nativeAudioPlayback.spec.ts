import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nativeAudioPlayback, parseNativeAudioCommand, resetNativeAudioPlaybackForTests, type NativeAudioState } from '../nativeAudioPlayback'

type Listener = (raw: unknown) => void

function fakePlugin(options: { syncHandle?: boolean } = {}) {
  const listeners: Listener[] = []
  const remove = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
  const plugin = {
    update: vi.fn<(state: NativeAudioState) => Promise<void>>().mockResolvedValue(undefined),
    setArtwork: vi.fn<(options: { mediaId: string; data: string | null }) => Promise<void>>().mockResolvedValue(undefined),
    stop: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    ensureNotifications: vi.fn<() => Promise<{ granted: boolean }>>().mockResolvedValue({ granted: true }),
    addListener: vi.fn<(event: string, listener: Listener) => { remove: () => Promise<void> } | Promise<{ remove: () => Promise<void> }>>(
      (_event, listener) => {
        listeners.push(listener)
        const handle = { remove }
        return options.syncHandle ? handle : Promise.resolve(handle)
      },
    ),
  }
  return { plugin, listeners, remove }
}

function installShell(plugin: unknown) {
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { AudioPlayback: plugin } }
}

const STATE: NativeAudioState = {
  mediaId: 'book:7',
  playing: true,
  positionMs: 1000,
  durationMs: 60_000,
  speed: 1,
  title: 'The Long Orbit',
  artist: 'Launch',
  album: 'Ada Vance',
  skipBackMs: 10_000,
  skipForwardMs: 30_000,
}

describe('nativeAudioPlayback', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    resetNativeAudioPlaybackForTests()
    vi.useRealTimers()
    delete (window as unknown as { Capacitor?: unknown }).Capacitor
  })

  it('is unavailable in a browser', () => {
    expect(nativeAudioPlayback()).toBeNull()
  })

  it('forwards state and artwork to the shell', () => {
    const { plugin } = fakePlugin()
    installShell(plugin)
    const native = nativeAudioPlayback()!

    native.update(STATE)
    native.setArtwork('book:7', 'abc=')

    expect(plugin.update).toHaveBeenCalledWith(STATE)
    expect(plugin.setArtwork).toHaveBeenCalledWith({ mediaId: 'book:7', data: 'abc=' })
  })

  it('stops at once without a grace period', () => {
    const { plugin } = fakePlugin()
    installShell(plugin)
    nativeAudioPlayback()!.stop()
    expect(plugin.stop).toHaveBeenCalledOnce()
  })

  it('lets the next book take over the session during the grace period', () => {
    const { plugin } = fakePlugin()
    installShell(plugin)
    const native = nativeAudioPlayback()!

    native.stop(5000)
    vi.advanceTimersByTime(4000)
    native.update({ ...STATE, mediaId: 'book:8' })
    vi.advanceTimersByTime(5000)

    expect(plugin.stop).not.toHaveBeenCalled()
  })

  it('stops after the grace period when nothing takes over', () => {
    const { plugin } = fakePlugin()
    installShell(plugin)
    nativeAudioPlayback()!.stop(5000)
    vi.advanceTimersByTime(5000)
    expect(plugin.stop).toHaveBeenCalledOnce()
  })

  it('asks for notifications once per run', async () => {
    const { plugin } = fakePlugin()
    installShell(plugin)
    const native = nativeAudioPlayback()!

    await expect(native.ensureNotifications()).resolves.toBe(true)
    await expect(nativeAudioPlayback()!.ensureNotifications()).resolves.toBe(true)
    expect(plugin.ensureNotifications).toHaveBeenCalledOnce()
  })

  it('treats a failed permission request as not granted', async () => {
    const { plugin } = fakePlugin()
    plugin.ensureNotifications.mockRejectedValue(new Error('no activity'))
    installShell(plugin)
    await expect(nativeAudioPlayback()!.ensureNotifications()).resolves.toBe(false)
  })

  it('delivers valid commands and drops malformed ones', () => {
    const { plugin, listeners } = fakePlugin()
    installShell(plugin)
    const handler = vi.fn<(command: unknown) => void>()
    nativeAudioPlayback()!.onCommand(handler)

    listeners[0]!({ action: 'skipBack' })
    listeners[0]!({ action: 'seekTo', positionMs: 'soon' })
    listeners[0]!({ action: 'reboot' })

    expect(handler).toHaveBeenCalledExactlyOnceWith({ action: 'skipBack' })
  })

  it('removes the listener even when unsubscribed before the handle arrives', async () => {
    const { plugin, listeners, remove } = fakePlugin()
    installShell(plugin)
    const handler = vi.fn<(command: unknown) => void>()

    const unsubscribe = nativeAudioPlayback()!.onCommand(handler)
    unsubscribe()
    listeners[0]!({ action: 'play' })
    await vi.runAllTimersAsync()

    expect(handler).not.toHaveBeenCalled()
    expect(remove).toHaveBeenCalledOnce()
  })

  it('accepts the bridge returning the listener handle directly', async () => {
    const { plugin, remove } = fakePlugin({ syncHandle: true })
    installShell(plugin)

    const unsubscribe = nativeAudioPlayback()!.onCommand(vi.fn<(command: unknown) => void>())
    await vi.runAllTimersAsync()
    unsubscribe()
    await vi.runAllTimersAsync()

    expect(remove).toHaveBeenCalledOnce()
  })
})

describe('parseNativeAudioCommand', () => {
  it.each([
    [{ action: 'play' }, { action: 'play' }],
    [{ action: 'pause' }, { action: 'pause' }],
    [{ action: 'skipForward' }, { action: 'skipForward' }],
    [
      { action: 'seekTo', positionMs: 42_000 },
      { action: 'seekTo', positionMs: 42_000 },
    ],
    [
      { action: 'setSpeed', speed: 1.5 },
      { action: 'setSpeed', speed: 1.5 },
    ],
  ])('accepts %j', (raw, expected) => {
    expect(parseNativeAudioCommand(raw)).toEqual(expected)
  })

  it.each([null, 'play', {}, { action: 'seekTo' }, { action: 'seekTo', positionMs: -1 }, { action: 'setSpeed', speed: 0 }, { action: 'eject' }])(
    'rejects %j',
    (raw) => {
      expect(parseNativeAudioCommand(raw)).toBeNull()
    },
  )
})
