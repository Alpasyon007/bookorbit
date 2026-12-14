import { ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUDIO_READER_DEFAULTS, type AudioReaderSettings } from '@bookorbit/types'
import { useAudioSettings } from '../useAudioSettings'

const stored = ref<AudioReaderSettings>({ ...AUDIO_READER_DEFAULTS })
const update = vi.fn<(patch: Partial<AudioReaderSettings>) => void>()

vi.mock('@/features/reader/shared/composables/useReaderSettings', () => ({
  useReaderDefaultSettings: () => ({ effective: stored, load: vi.fn<() => Promise<void>>().mockResolvedValue(undefined), update }),
}))

describe('useAudioSettings playback speed', () => {
  beforeEach(() => {
    update.mockReset()
    stored.value = { ...AUDIO_READER_DEFAULTS }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('stores every supported speed as it is, up to 4x', () => {
    const onSpeed = vi.fn<(rate: number) => void>()
    const settings = useAudioSettings(onSpeed, vi.fn<(vol: number) => void>())

    settings.setPlaybackSpeed(3.5)

    expect(settings.playbackSpeed.value).toBe(3.5)
    expect(update).toHaveBeenCalledWith({ playbackSpeed: 3.5 })
    expect(onSpeed).toHaveBeenCalledWith(3.5)
  })

  it('clamps to the supported range', () => {
    const settings = useAudioSettings(vi.fn<(rate: number) => void>(), vi.fn<(vol: number) => void>())
    settings.setPlaybackSpeed(9)
    expect(settings.playbackSpeed.value).toBe(4)
    settings.setPlaybackSpeed(0.1)
    expect(settings.playbackSpeed.value).toBe(0.5)
  })

  it('restores the stored speed on init', async () => {
    stored.value = { ...AUDIO_READER_DEFAULTS, playbackSpeed: 4 }
    const onSpeed = vi.fn<(rate: number) => void>()
    const settings = useAudioSettings(onSpeed, vi.fn<(vol: number) => void>())

    await settings.init()

    expect(settings.playbackSpeed.value).toBe(4)
    expect(onSpeed).toHaveBeenCalledWith(4)
  })
})
