import { computed, onUnmounted, ref, type Ref } from 'vue'

export const SLEEP_TIMER_PRESETS = [5, 10, 15, 30, 45, 60, 90] as const

/** What the audiobook view drives, whether the page or the app's engine runs the timer. */
export interface SleepTimerControls {
  remainingSeconds: Readonly<Ref<number>>
  atChapterEnd: Readonly<Ref<boolean>>
  active: Readonly<Ref<boolean>>
  start: (minutes: number) => void
  extend: (minutes: number) => void
  startAtChapterEnd: (endMs: number) => void
  retargetChapterEnd: (endMs: number | null) => void
  checkPosition: (positionMs: number) => void
  cancel: () => void
}

/** How far past a chapter's end the playhead may be when the check runs and still count as "at the end". */
const CHAPTER_END_TOLERANCE_MS = 250

/**
 * Sleep timer for the audiobook player. A minutes timer counts down to a wall-clock deadline, so a
 * throttled background tab or a sleeping WebView cannot stretch it; an end-of-chapter timer fires
 * when the playhead reaches the end of the chapter, checked by the player's position ticker.
 *
 * `onExpire` receives the chapter end the playhead should rest on, when the timer was for a chapter.
 */
export function useSleepTimer(onExpire: (chapterEndMs: number | null) => void, now: () => number = Date.now) {
  const remainingSeconds = ref(0)
  const chapterEndMs = ref<number | null>(null)
  let deadline: number | null = null
  let interval: ReturnType<typeof setInterval> | null = null

  const atChapterEnd = computed(() => chapterEndMs.value !== null)
  const active = computed(() => atChapterEnd.value || remainingSeconds.value > 0)

  function stopCountdown() {
    if (interval === null) return
    clearInterval(interval)
    interval = null
  }

  function cancel() {
    stopCountdown()
    deadline = null
    remainingSeconds.value = 0
    chapterEndMs.value = null
  }

  function tick() {
    if (deadline === null) return
    const left = Math.ceil((deadline - now()) / 1000)
    if (left > 0) {
      remainingSeconds.value = left
      return
    }
    cancel()
    onExpire(null)
  }

  function start(minutes: number) {
    cancel()
    deadline = now() + minutes * 60_000
    tick()
    interval = setInterval(tick, 1000)
  }

  function extend(minutes: number) {
    if (deadline === null) return
    deadline += minutes * 60_000
    tick()
  }

  function startAtChapterEnd(endMs: number) {
    cancel()
    chapterEndMs.value = endMs
  }

  /** After a seek or skip, follows the listener to the chapter they landed in. */
  function retargetChapterEnd(endMs: number | null) {
    if (chapterEndMs.value === null || endMs === null) return
    chapterEndMs.value = endMs
  }

  /** Called with the absolute playhead position while playing. */
  function checkPosition(positionMs: number) {
    const endMs = chapterEndMs.value
    if (endMs === null || positionMs < endMs - CHAPTER_END_TOLERANCE_MS) return
    cancel()
    onExpire(endMs)
  }

  onUnmounted(cancel)

  return { remainingSeconds, atChapterEnd, active, start, extend, startAtChapterEnd, retargetChapterEnd, checkPosition, cancel }
}
