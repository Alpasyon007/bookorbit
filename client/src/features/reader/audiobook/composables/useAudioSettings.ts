import { ref } from 'vue'
import type { AudioReaderSettings } from '@bookorbit/types'
import { AUDIO_READER_DEFAULTS } from '@bookorbit/types'
import { useReaderDefaultSettings } from '@/features/reader/shared/composables/useReaderSettings'

export const AUDIO_SPEED_MIN = 0.5
export const AUDIO_SPEED_MAX = 4

function clampSpeed(rate: number): number {
  return Math.min(AUDIO_SPEED_MAX, Math.max(AUDIO_SPEED_MIN, Math.round(rate * 100) / 100))
}

export function useAudioSettings(onSpeedChange: (rate: number) => void, onVolumeChange: (vol: number) => void) {
  const { effective, load, update } = useReaderDefaultSettings<AudioReaderSettings>('m4b')

  const playbackSpeed = ref(AUDIO_READER_DEFAULTS.playbackSpeed)
  const volume = ref(AUDIO_READER_DEFAULTS.volume)
  const skipBackSeconds = ref(AUDIO_READER_DEFAULTS.skipBackSeconds)
  const skipForwardSeconds = ref(AUDIO_READER_DEFAULTS.skipForwardSeconds)

  async function init() {
    await load()
    playbackSpeed.value = effective.value.playbackSpeed
    volume.value = effective.value.volume
    skipBackSeconds.value = effective.value.skipBackSeconds
    skipForwardSeconds.value = effective.value.skipForwardSeconds
    onSpeedChange(playbackSpeed.value)
    onVolumeChange(volume.value)
  }

  function setPlaybackSpeed(rate: number) {
    const next = clampSpeed(rate)
    playbackSpeed.value = next
    update({ playbackSpeed: next })
    onSpeedChange(next)
  }

  function setVolume(vol: number) {
    volume.value = vol
    update({ volume: vol })
    onVolumeChange(vol)
  }

  function setSkipBackSeconds(secs: number) {
    skipBackSeconds.value = secs
    update({ skipBackSeconds: secs })
  }

  function setSkipForwardSeconds(secs: number) {
    skipForwardSeconds.value = secs
    update({ skipForwardSeconds: secs })
  }

  return {
    playbackSpeed,
    volume,
    skipBackSeconds,
    skipForwardSeconds,
    init,
    setPlaybackSpeed,
    setVolume,
    setSkipBackSeconds,
    setSkipForwardSeconds,
  }
}
