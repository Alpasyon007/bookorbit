import { onScopeDispose, ref, watch, type Ref } from 'vue'
import { offlineCache } from '../lib/offline-cache'

/** The cover saved with a download, as an object URL that works offline; null while it loads or when there is none. */
export function useOfflineCover(cacheUrl: () => string | null): Ref<string | null> {
  const src = ref<string | null>(null)
  let current: string | null = null
  let sequence = 0

  function release() {
    if (current) URL.revokeObjectURL(current)
    current = null
  }

  watch(
    cacheUrl,
    async (url) => {
      const request = ++sequence
      release()
      src.value = null
      if (!url) return
      try {
        const response = await offlineCache()?.match(url)
        if (!response || request !== sequence) return
        const objectUrl = URL.createObjectURL(await response.blob())
        if (request !== sequence) {
          URL.revokeObjectURL(objectUrl)
          return
        }
        current = objectUrl
        src.value = objectUrl
      } catch {
        src.value = null
      }
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    sequence += 1
    release()
  })

  return src
}
