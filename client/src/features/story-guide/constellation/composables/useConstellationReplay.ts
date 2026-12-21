import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import type { Constellation } from '../lib/constellation'

const STEP_MS = 140
const SHORTEST_MS = 3_000
const LONGEST_MS = 12_000

/** Where the replay stands among the map's steps; the last one is the reader's own page. */
export function useConstellationReplay(map: Ref<Constellation>) {
  const last = computed(() => Math.max(0, map.value.steps.length - 1))
  const index = ref(last.value)
  const playing = ref(false)
  let frame = 0

  /** Null once everything the reader has met is on the map. */
  const step = computed(() => (index.value >= last.value ? null : (map.value.steps[index.value] ?? null)))

  function stop(): void {
    playing.value = false
    cancelAnimationFrame(frame)
  }

  function play(): void {
    if (last.value === 0) return
    const from = index.value >= last.value ? 0 : index.value
    const duration = Math.min(LONGEST_MS, Math.max(SHORTEST_MS, last.value * STEP_MS)) * ((last.value - from) / last.value)
    let startedAt: number | null = null
    index.value = from
    playing.value = true
    const tick = (now: number) => {
      startedAt ??= now
      const share = Math.min(1, (now - startedAt) / duration)
      index.value = from + Math.round((last.value - from) * share)
      if (share < 1) frame = requestAnimationFrame(tick)
      else stop()
    }
    frame = requestAnimationFrame(tick)
  }

  function toggle(): void {
    if (playing.value) stop()
    else play()
  }

  function seek(next: number): void {
    stop()
    index.value = Math.min(last.value, Math.max(0, Math.round(next)))
  }

  watch(last, (value) => {
    stop()
    index.value = value
  })
  onScopeDispose(stop)

  return { index, last, step, playing, toggle, seek }
}
