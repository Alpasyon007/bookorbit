import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSleepTimer } from '../useSleepTimer'

describe('useSleepTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('counts down and expires once at the deadline', () => {
    const onExpire = vi.fn<(chapterEndMs: number | null) => void>()
    const timer = useSleepTimer(onExpire)

    timer.start(1)
    expect(timer.remainingSeconds.value).toBe(60)
    expect(timer.active.value).toBe(true)

    vi.advanceTimersByTime(30_000)
    expect(timer.remainingSeconds.value).toBe(30)

    vi.advanceTimersByTime(30_000)
    expect(onExpire).toHaveBeenCalledExactlyOnceWith(null)
    expect(timer.active.value).toBe(false)

    vi.advanceTimersByTime(60_000)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('follows the wall clock even when ticks are delayed', () => {
    let clock = 0
    const onExpire = vi.fn<(chapterEndMs: number | null) => void>()
    const timer = useSleepTimer(onExpire, () => clock)

    timer.start(5)
    clock = 5 * 60_000
    vi.advanceTimersByTime(1000)

    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('extends a running timer', () => {
    const onExpire = vi.fn<(chapterEndMs: number | null) => void>()
    const timer = useSleepTimer(onExpire)

    timer.start(1)
    timer.extend(15)
    expect(timer.remainingSeconds.value).toBe(16 * 60)

    vi.advanceTimersByTime(60_000)
    expect(onExpire).not.toHaveBeenCalled()
  })

  it('stops at the end of the chapter and reports where', () => {
    const onExpire = vi.fn<(chapterEndMs: number | null) => void>()
    const timer = useSleepTimer(onExpire)

    timer.startAtChapterEnd(120_000)
    expect(timer.atChapterEnd.value).toBe(true)

    timer.checkPosition(100_000)
    expect(onExpire).not.toHaveBeenCalled()

    timer.checkPosition(120_100)
    expect(onExpire).toHaveBeenCalledExactlyOnceWith(120_000)
    expect(timer.active.value).toBe(false)
  })

  it('follows a seek into another chapter', () => {
    const onExpire = vi.fn<(chapterEndMs: number | null) => void>()
    const timer = useSleepTimer(onExpire)

    timer.startAtChapterEnd(120_000)
    timer.retargetChapterEnd(300_000)
    timer.checkPosition(200_000)
    expect(onExpire).not.toHaveBeenCalled()

    timer.checkPosition(300_000)
    expect(onExpire).toHaveBeenCalledExactlyOnceWith(300_000)
  })

  it('ignores retargeting when no chapter timer runs', () => {
    const onExpire = vi.fn<(chapterEndMs: number | null) => void>()
    const timer = useSleepTimer(onExpire)

    timer.start(10)
    timer.retargetChapterEnd(300_000)
    expect(timer.atChapterEnd.value).toBe(false)
  })

  it('cancels either kind of timer', () => {
    const onExpire = vi.fn<(chapterEndMs: number | null) => void>()
    const timer = useSleepTimer(onExpire)

    timer.start(1)
    timer.cancel()
    vi.advanceTimersByTime(120_000)

    timer.startAtChapterEnd(1000)
    timer.cancel()
    timer.checkPosition(5000)

    expect(onExpire).not.toHaveBeenCalled()
    expect(timer.active.value).toBe(false)
  })
})
