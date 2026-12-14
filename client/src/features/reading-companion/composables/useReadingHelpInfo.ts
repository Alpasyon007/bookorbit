import { readonly, ref } from 'vue'

import { fetchReadingHelpInfo, type ReadingHelpServerInfo } from '../api/reading-help.api'

const info = ref<ReadingHelpServerInfo | null>(null)
const loading = ref(false)
const failed = ref(false)
let inflight: Promise<void> | null = null

async function load(): Promise<void> {
  loading.value = true
  failed.value = false
  try {
    info.value = await fetchReadingHelpInfo()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

/**
 * Whether reading help can answer on this server, from `app-info`, shared by every reader for the
 * session. A refusal that says otherwise (the admin turned it off, the Careful slot emptied) updates
 * it through `markOff` and `markCarefulOff` without another request.
 */
export function useReadingHelpInfo() {
  function refresh(): Promise<void> {
    inflight ??= load().finally(() => {
      inflight = null
    })
    return inflight
  }

  function ensure(): Promise<void> {
    return info.value ? Promise.resolve() : refresh()
  }

  function markOff() {
    if (info.value) info.value = { ...info.value, enabled: false }
  }

  function markCarefulOff() {
    if (info.value) info.value = { ...info.value, careful: false }
  }

  return { info: readonly(info), loading: readonly(loading), failed: readonly(failed), ensure, refresh, markOff, markCarefulOff }
}

/** Forgets the shared answer; for specs. */
export function resetReadingHelpInfo() {
  info.value = null
  loading.value = false
  failed.value = false
  inflight = null
}
