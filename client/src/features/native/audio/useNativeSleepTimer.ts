import { computed, shallowRef } from 'vue'
import type { NativeAudioQueue } from './useNativeAudioQueue'
import type { SleepTimerControls } from './useSleepTimer'

/** Played again when a minutes timer stops playback, for a listener who drifted off mid-sentence. */
export const SLEEP_REWIND_MS = 10_000

/**
 * The sleep timer's controls backed by the app's engine, which keeps counting and stops playback with
 * the screen off or the view closed. An end-of-chapter timer rests on the chapter boundary, as in a browser.
 */
export function useNativeSleepTimer(): SleepTimerControls & { attach: (queue: NativeAudioQueue) => void } {
  const queue = shallowRef<NativeAudioQueue | null>(null)
  const remainingMs = computed(() => queue.value?.sleepRemainingMs.value ?? null)
  const atChapterEnd = computed(() => remainingMs.value === -1)
  const remainingSeconds = computed(() => (remainingMs.value !== null && remainingMs.value > 0 ? Math.ceil(remainingMs.value / 1000) : 0))
  const active = computed(() => remainingMs.value !== null)
  let chapterEndMs: number | null = null

  function start(minutes: number) {
    chapterEndMs = null
    queue.value?.setSleepTimer({ mode: 'duration', durationMs: minutes * 60_000 }, SLEEP_REWIND_MS)
  }

  function extend(minutes: number) {
    if (remainingSeconds.value > 0) queue.value?.extendSleepTimer(minutes * 60_000)
  }

  function startAtChapterEnd(endMs: number) {
    chapterEndMs = endMs
    queue.value?.setSleepTimer({ mode: 'endOfChapter', chapterEndMs: endMs }, 0)
  }

  function retargetChapterEnd(endMs: number | null) {
    if (!atChapterEnd.value || endMs === null || endMs === chapterEndMs) return
    startAtChapterEnd(endMs)
  }

  function checkPosition() {}

  function cancel() {
    chapterEndMs = null
    if (active.value) queue.value?.setSleepTimer({ mode: 'off' }, 0)
  }

  function attach(next: NativeAudioQueue) {
    queue.value = next
  }

  return { remainingSeconds, atChapterEnd, active, start, extend, startAtChapterEnd, retargetChapterEnd, checkPosition, cancel, attach }
}
