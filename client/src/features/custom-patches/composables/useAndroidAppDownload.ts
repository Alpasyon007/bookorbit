import { ref } from 'vue'
import type { AppPackageRelease } from '@bookorbit/types'
import { fetchAppRelease } from '@/features/native/update/update-api'
import { downloadFromUrl } from '@/lib/download'

const PACKAGE_ENDPOINT = '/api/v1/bookorbitpp/app-update/package'

export function useAndroidAppDownload() {
  const release = ref<AppPackageRelease | null>(null)
  const loaded = ref(false)
  const busy = ref(false)
  const failed = ref(false)

  async function refresh() {
    release.value = await fetchAppRelease()
    loaded.value = true
  }

  async function run(task: () => Promise<void>) {
    if (busy.value) return
    busy.value = true
    failed.value = false
    try {
      await task()
    } catch {
      failed.value = true
    } finally {
      busy.value = false
    }
  }

  function check() {
    return run(refresh)
  }

  /**
   * The browser fetches the link with the session cookie, which may have expired while the page was
   * open. Asking for the release first renews it, and notices a server that stopped offering the app.
   */
  function download() {
    return run(async () => {
      await refresh()
      if (release.value) await downloadFromUrl(PACKAGE_ENDPOINT, `BookOrbitPP-${release.value.versionName}.apk`)
    })
  }

  return { release, loaded, busy, failed, check, download }
}
