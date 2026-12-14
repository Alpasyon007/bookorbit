import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useStoryPlayer } from '../composables/useStoryPlayer'

function setup(options: { count?: number; autoplay?: boolean; blocked?: boolean } = {}) {
  const count = ref(options.count ?? 3)
  const blocked = ref(options.blocked ?? false)
  const scope = effectScope()
  const player = scope.run(() =>
    useStoryPlayer({ count: () => count.value, autoplay: options.autoplay ?? true, blocked: () => blocked.value, durationMs: 1000, tickMs: 50 }),
  )!
  return { player, count, blocked, scope }
}

describe('useStoryPlayer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('moves to the next card when the current one has run its time', async () => {
    const { player, scope } = setup()
    await nextTick()
    vi.advanceTimersByTime(1050)
    expect(player.index.value).toBe(1)
    scope.stop()
  })

  it('stops on the last card instead of looping', async () => {
    const { player, scope } = setup({ count: 2 })
    await nextTick()
    vi.advanceTimersByTime(5000)
    expect(player.index.value).toBe(1)
    expect(player.finished.value).toBe(true)
    expect(player.running.value).toBe(false)
    scope.stop()
  })

  it('starts paused when autoplay is off and plays on demand', async () => {
    const { player, scope } = setup({ autoplay: false })
    await nextTick()
    vi.advanceTimersByTime(3000)
    expect(player.index.value).toBe(0)
    player.togglePause()
    await nextTick()
    vi.advanceTimersByTime(1050)
    expect(player.index.value).toBe(1)
    scope.stop()
  })

  it('holds still while held or blocked', async () => {
    const { player, blocked, scope } = setup()
    await nextTick()
    player.hold()
    await nextTick()
    vi.advanceTimersByTime(3000)
    expect(player.index.value).toBe(0)
    player.release()
    blocked.value = true
    await nextTick()
    vi.advanceTimersByTime(3000)
    expect(player.index.value).toBe(0)
    scope.stop()
  })

  it('steps and clamps by hand', () => {
    const { player, scope } = setup()
    player.prev()
    expect(player.index.value).toBe(0)
    player.next()
    player.next()
    player.next()
    expect(player.index.value).toBe(2)
    expect(player.progress.value).toBe(1)
    player.goTo(-4)
    expect(player.index.value).toBe(0)
    scope.stop()
  })

  it('pulls the index back when the story gets shorter', async () => {
    const { player, count, scope } = setup({ count: 5 })
    player.goTo(4)
    count.value = 2
    await nextTick()
    expect(player.index.value).toBe(1)
    scope.stop()
  })
})
