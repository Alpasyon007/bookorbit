import { computed, onScopeDispose, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'

export interface StoryPlayerOptions {
  count: MaybeRefOrGetter<number>
  /** How long a card stays before the story moves on by itself. */
  durationMs?: number
  /** Starts paused when false, for readers who asked the system for less motion. */
  autoplay?: MaybeRefOrGetter<boolean>
  /** Anything else that should hold the story still: a hidden tab, a share sheet. */
  blocked?: MaybeRefOrGetter<boolean>
  tickMs?: number
}

export function useStoryPlayer(options: StoryPlayerOptions) {
  const durationMs = options.durationMs ?? 8000
  const tickMs = options.tickMs ?? 50

  const index = ref(0)
  const elapsed = ref(0)
  const paused = ref(toValue(options.autoplay) === false)
  const holding = ref(false)

  const count = computed(() => Math.max(0, toValue(options.count)))
  const isFirst = computed(() => index.value <= 0)
  const isLast = computed(() => index.value >= count.value - 1)
  const progress = computed(() => Math.min(1, elapsed.value / durationMs))
  const finished = computed(() => isLast.value && progress.value >= 1)
  const running = computed(() => count.value > 0 && !paused.value && !holding.value && !toValue(options.blocked) && !finished.value)

  let timer: ReturnType<typeof setInterval> | null = null
  let lastTick = 0

  function tick(): void {
    const now = Date.now()
    elapsed.value += now - lastTick
    lastTick = now
    if (elapsed.value < durationMs) return
    if (isLast.value) {
      elapsed.value = durationMs
      return
    }
    index.value += 1
    elapsed.value = 0
  }

  function stop(): void {
    if (timer !== null) clearInterval(timer)
    timer = null
  }

  watch(
    running,
    (value) => {
      stop()
      if (!value) return
      lastTick = Date.now()
      timer = setInterval(tick, tickMs)
    },
    { immediate: true },
  )

  watch(count, (value) => {
    if (index.value > value - 1) goTo(Math.max(0, value - 1))
  })

  function goTo(target: number): void {
    if (count.value === 0) return
    index.value = Math.min(Math.max(0, target), count.value - 1)
    elapsed.value = 0
    lastTick = Date.now()
  }

  function next(): void {
    if (isLast.value) {
      elapsed.value = durationMs
      return
    }
    goTo(index.value + 1)
  }

  function prev(): void {
    goTo(index.value - 1)
  }

  function togglePause(): void {
    if (finished.value) {
      goTo(index.value)
      paused.value = false
      return
    }
    paused.value = !paused.value
  }

  function hold(): void {
    holding.value = true
  }

  function release(): void {
    holding.value = false
  }

  onScopeDispose(stop)

  return { index, progress, paused, holding, running, finished, isFirst, isLast, goTo, next, prev, togglePause, hold, release }
}
