import { computed, shallowRef, watch, type WatchSource } from 'vue'
import type { ReleaseCandidateItem } from '@bookorbit/types'
import { isBelowAutoFloor } from '../requestResearch'
import { useRequestResearch } from './useRequestResearch'

/**
 * BookOrbit++: a second look before a hand-picked release that the automatic search would have
 * turned down is sent. The picker lists everything a source returned, so the score floor that
 * guards an automatic grab guards nothing here; this asks once instead of refusing.
 *
 * `send` is the picker's own grab, untouched: a release at or above the floor, or any release while
 * the floor is not known, goes straight to it. `scope` names what the parked release belongs to,
 * so one left waiting cannot be confirmed against a different request.
 */
export function useLowScoreGrabConfirm<Sent>(send: (release: ReleaseCandidateItem) => Sent, scope?: WatchSource<unknown>) {
  const { options, loadOptions } = useRequestResearch()
  const pendingRelease = shallowRef<ReleaseCandidateItem | null>(null)
  const floor = computed(() => options.value?.autoGrabMinScore ?? null)

  // Asked again per picker, behind the cached answer, so a floor changed in settings is not warned about from memory for long.
  void loadOptions(true)

  if (scope) watch(scope, cancelGrab)

  /** What `send` answered is handed back, so a grab that rejects still reaches whoever called this, as it did when the button called `send` itself. */
  function requestGrab(release: ReleaseCandidateItem): Sent | undefined {
    if (!isBelowAutoFloor(release.score, floor.value)) return send(release)
    pendingRelease.value = release
    return undefined
  }

  function confirmGrab(): Sent | undefined {
    const release = pendingRelease.value
    pendingRelease.value = null
    return release ? send(release) : undefined
  }

  function cancelGrab(): void {
    pendingRelease.value = null
  }

  return { pendingRelease, floor, requestGrab, confirmGrab, cancelGrab }
}
