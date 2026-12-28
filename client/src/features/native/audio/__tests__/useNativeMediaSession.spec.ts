import { defineComponent, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NativeAudioCommand, NativeAudioState } from '@/features/native/nativeAudioPlayback'
import { resetNativeAudioPlaybackForTests } from '@/features/native/nativeAudioPlayback'
import { blobUrlToBase64, needsPositionSync, useNativeMediaSession, type NativeMediaSession, type NativeSessionState } from '../useNativeMediaSession'

type Listener = (raw: unknown) => void

function installShell() {
  const listeners: Listener[] = []
  const plugin = {
    update: vi.fn<(state: NativeAudioState) => Promise<void>>().mockResolvedValue(undefined),
    setArtwork: vi.fn<(options: { mediaId: string; data: string | null }) => Promise<void>>().mockResolvedValue(undefined),
    stop: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    ensureNotifications: vi.fn<() => Promise<{ granted: boolean }>>().mockResolvedValue({ granted: true }),
    addListener: vi.fn<(event: string, listener: Listener) => Promise<{ remove: () => Promise<void> }>>((_event, listener) => {
      listeners.push(listener)
      return Promise.resolve({ remove: vi.fn<() => Promise<void>>().mockResolvedValue(undefined) })
    }),
  }
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { AudioPlayback: plugin } }
  return { plugin, listeners }
}

const BASE: NativeSessionState = {
  playing: false,
  durationMs: 3_600_000,
  speed: 1,
  title: 'The Long Orbit',
  artist: 'Launch',
  album: 'Ada Vance',
  skipBackMs: 10_000,
  skipForwardMs: 30_000,
}

function host() {
  const state = ref<NativeSessionState | null>(null)
  const position = ref(0)
  const onCommand = vi.fn<(command: NativeAudioCommand) => void>()
  let session: NativeMediaSession | null = null
  const wrapper = mount(
    defineComponent({
      setup() {
        session = useNativeMediaSession({ mediaId: 'book:7', state: () => state.value, positionMs: () => position.value, onCommand })
        return () => null
      },
    }),
  )
  return { wrapper, state, position, onCommand, session: () => session! }
}

describe('needsPositionSync', () => {
  const sent = { positionMs: 10_000, at: 1_000, playing: true, speed: 2 }

  it('syncs the first report', () => {
    expect(needsPositionSync(null, 0, 0)).toBe(true)
  })

  it('leaves a playhead that moves as extrapolated alone', () => {
    expect(needsPositionSync(sent, 14_000, 3_000)).toBe(false)
  })

  it('syncs after a seek', () => {
    expect(needsPositionSync(sent, 40_000, 3_000)).toBe(true)
  })

  it('resyncs periodically while playing', () => {
    expect(needsPositionSync(sent, 40_000, 16_000)).toBe(true)
  })

  it('syncs any move while paused', () => {
    const paused = { ...sent, playing: false }
    expect(needsPositionSync(paused, 10_100, 60_000)).toBe(false)
    expect(needsPositionSync(paused, 12_000, 2_000)).toBe(true)
  })
})

describe('useNativeMediaSession', () => {
  beforeEach(() => {
    resetNativeAudioPlaybackForTests()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    delete (window as unknown as { Capacitor?: unknown }).Capacitor
  })

  it('is inactive in a browser', () => {
    const { session, wrapper } = host()
    expect(session().active).toBe(false)
    wrapper.unmount()
  })

  it('reports nothing until the player is ready, then the whole state once', async () => {
    const { plugin } = installShell()
    const { state, position, wrapper } = host()
    expect(plugin.update).not.toHaveBeenCalled()

    position.value = 5_000
    state.value = { ...BASE }
    await nextTick()
    state.value = { ...BASE }
    await nextTick()

    expect(plugin.update).toHaveBeenCalledExactlyOnceWith({ ...BASE, mediaId: 'book:7', positionMs: 5_000 })
    wrapper.unmount()
  })

  it('reports state changes and seeks but not steady progress', async () => {
    const { plugin } = installShell()
    const { state, position, wrapper } = host()
    state.value = { ...BASE, playing: true }
    await nextTick()

    position.value = 500
    await nextTick()
    expect(plugin.update).toHaveBeenCalledTimes(1)

    position.value = 600_000
    await nextTick()
    expect(plugin.update).toHaveBeenCalledTimes(2)
    expect(plugin.update).toHaveBeenLastCalledWith(expect.objectContaining({ positionMs: 600_000 }))

    state.value = { ...BASE, playing: true, artist: 'Orbit' }
    await nextTick()
    expect(plugin.update).toHaveBeenCalledTimes(3)
    wrapper.unmount()
  })

  it('asks for notifications when playback first starts', async () => {
    const { plugin } = installShell()
    const { state, wrapper } = host()
    state.value = { ...BASE }
    await nextTick()
    expect(plugin.ensureNotifications).not.toHaveBeenCalled()

    state.value = { ...BASE, playing: true }
    await nextTick()
    state.value = { ...BASE, playing: false }
    await nextTick()
    state.value = { ...BASE, playing: true }
    await nextTick()
    expect(plugin.ensureNotifications).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('routes shell commands to the player', async () => {
    const { listeners } = installShell()
    const { onCommand, wrapper } = host()
    await nextTick()

    listeners[0]!({ action: 'seekTo', positionMs: 90_000 })

    expect(onCommand).toHaveBeenCalledExactlyOnceWith({ action: 'seekTo', positionMs: 90_000 })
    wrapper.unmount()
  })

  it('ends the session on unmount', () => {
    const { plugin } = installShell()
    const { wrapper } = host()
    wrapper.unmount()
    expect(plugin.stop).toHaveBeenCalledOnce()
  })

  it('keeps the session through a hand-over to the next book', () => {
    vi.useFakeTimers()
    const { plugin } = installShell()
    const { wrapper, session } = host()

    session().keepAliveForNextBook()
    wrapper.unmount()
    expect(plugin.stop).not.toHaveBeenCalled()

    vi.advanceTimersByTime(20_000)
    expect(plugin.stop).toHaveBeenCalledOnce()
  })

  it('sends artwork and repeats it with the first report', async () => {
    const { plugin } = installShell()
    vi.stubGlobal('fetch', vi.fn<(url: string) => Promise<Response>>().mockResolvedValue(new Response(new Uint8Array([104, 105]))))
    const { state, session, wrapper } = host()

    await session().setArtworkFromUrl('blob:cover')
    expect(plugin.setArtwork).toHaveBeenCalledExactlyOnceWith({ mediaId: 'book:7', data: 'aGk=' })

    state.value = { ...BASE }
    await nextTick()
    expect(plugin.setArtwork).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})

describe('blobUrlToBase64', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns null when the blob cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn<(url: string) => Promise<Response>>().mockRejectedValue(new TypeError('revoked')))
    await expect(blobUrlToBase64('blob:gone')).resolves.toBeNull()
  })
})
