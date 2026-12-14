import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { NativeSleepTimer } from '@/features/native/player-plugin'
import type { NativeAudioQueue } from '../useNativeAudioQueue'
import { SLEEP_REWIND_MS, useNativeSleepTimer } from '../useNativeSleepTimer'

function engineQueue() {
  const sleepRemainingMs = ref<number | null>(null)
  const setSleepTimer = vi.fn<(timer: NativeSleepTimer, rewindMs: number) => void>()
  const extendSleepTimer = vi.fn<(addMs: number) => void>()
  const queue = { sleepRemainingMs, setSleepTimer, extendSleepTimer } as unknown as NativeAudioQueue
  return { queue, sleepRemainingMs, setSleepTimer, extendSleepTimer }
}

describe('useNativeSleepTimer', () => {
  it('shows the time the engine reports', () => {
    const { queue, sleepRemainingMs } = engineQueue()
    const sleep = useNativeSleepTimer()
    sleep.attach(queue)
    expect(sleep.active.value).toBe(false)

    sleepRemainingMs.value = 90_500
    expect(sleep.active.value).toBe(true)
    expect(sleep.remainingSeconds.value).toBe(91)
    expect(sleep.atChapterEnd.value).toBe(false)

    sleepRemainingMs.value = -1
    expect(sleep.atChapterEnd.value).toBe(true)
    expect(sleep.remainingSeconds.value).toBe(0)
  })

  it('sets a minutes timer that rewinds a little, and extends it', () => {
    const { queue, sleepRemainingMs, setSleepTimer, extendSleepTimer } = engineQueue()
    const sleep = useNativeSleepTimer()
    sleep.attach(queue)

    sleep.start(15)
    expect(setSleepTimer).toHaveBeenCalledWith({ mode: 'duration', durationMs: 900_000 }, SLEEP_REWIND_MS)

    sleep.extend(15)
    expect(extendSleepTimer).not.toHaveBeenCalled()
    sleepRemainingMs.value = 600_000
    sleep.extend(15)
    expect(extendSleepTimer).toHaveBeenCalledWith(900_000)

    sleep.cancel()
    expect(setSleepTimer).toHaveBeenLastCalledWith({ mode: 'off' }, 0)
  })

  it('rests on the chapter boundary and follows the listener to another chapter', () => {
    const { queue, sleepRemainingMs, setSleepTimer } = engineQueue()
    const sleep = useNativeSleepTimer()
    sleep.attach(queue)

    sleep.startAtChapterEnd(120_000)
    sleepRemainingMs.value = -1
    sleep.retargetChapterEnd(120_000)
    sleep.retargetChapterEnd(null)
    expect(setSleepTimer).toHaveBeenCalledExactlyOnceWith({ mode: 'endOfChapter', chapterEndMs: 120_000 }, 0)

    sleep.retargetChapterEnd(300_000)
    expect(setSleepTimer).toHaveBeenLastCalledWith({ mode: 'endOfChapter', chapterEndMs: 300_000 }, 0)
  })

  it('does nothing to the engine when no timer runs', () => {
    const { queue, setSleepTimer } = engineQueue()
    const sleep = useNativeSleepTimer()
    sleep.attach(queue)

    sleep.cancel()
    sleep.retargetChapterEnd(300_000)
    expect(setSleepTimer).not.toHaveBeenCalled()
  })
})
