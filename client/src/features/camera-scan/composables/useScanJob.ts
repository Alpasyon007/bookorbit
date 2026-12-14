import { onScopeDispose, ref, shallowRef } from 'vue'
import { scanFailureOf, type ScanFailure } from '../api/cameraScanApi'

export type ScanPhase = 'idle' | 'working' | 'done' | 'failed'

/**
 * One scan at a time: starting another or leaving the screen aborts the one in flight, so an AI
 * request nobody waits for stops spending, and a late answer never lands on a newer scan.
 */
export function useScanJob<T>() {
  const phase = ref<ScanPhase>('idle')
  const result = shallowRef<T | null>(null)
  const failure = ref<ScanFailure | null>(null)
  let controller: AbortController | null = null

  async function run(task: (signal: AbortSignal) => Promise<T>): Promise<T | null> {
    controller?.abort()
    const own = new AbortController()
    controller = own
    phase.value = 'working'
    result.value = null
    failure.value = null
    try {
      const value = await task(own.signal)
      if (controller !== own) return null
      result.value = value
      phase.value = 'done'
      return value
    } catch (reason) {
      if (controller !== own) return null
      const kind = scanFailureOf(reason)
      if (kind === null) {
        phase.value = 'idle'
        return null
      }
      failure.value = kind
      phase.value = 'failed'
      return null
    } finally {
      if (controller === own) controller = null
    }
  }

  function reset(): void {
    controller?.abort()
    controller = null
    phase.value = 'idle'
    result.value = null
    failure.value = null
  }

  onScopeDispose(reset)

  return { phase, result, failure, run, reset }
}

/** An object URL for the photo being scanned, released when it is replaced or the screen closes. */
export function usePhotoPreview() {
  const url = ref<string | null>(null)

  function show(blob: Blob): void {
    clear()
    url.value = URL.createObjectURL(blob)
  }

  function clear(): void {
    if (url.value) URL.revokeObjectURL(url.value)
    url.value = null
  }

  onScopeDispose(clear)

  return { url, show, clear }
}
