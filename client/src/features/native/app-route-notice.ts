import { toast } from 'vue-sonner'
import { i18n } from '@/i18n'

/** The server's answer when a route upstream reserves for its attested apps refuses a session. */
const APP_ROUTE_REFUSED = 'APP_ATTEST_REQUIRED'

let shown = false

/**
 * BookOrbit++: notebook, story guides, Year in Review and other app features call routes a server
 * only opens to sessions when it runs this fork with `FORK_OPEN_APP_ROUTES` on. Otherwise every one
 * of them fails with a generic error, so the first refusal says once what to change.
 */
export function noteAppRouteRefusal(response: Response): void {
  if (shown || response.status !== 403) return
  void response
    .clone()
    .json()
    .then(
      (body: unknown) => {
        if (shown || (body as { errorCode?: unknown } | null)?.errorCode !== APP_ROUTE_REFUSED) return
        shown = true
        toast.error(i18n.global.t('bookorbitpp.nativeApp.appRoutesRefused.title'), {
          description: i18n.global.t('bookorbitpp.nativeApp.appRoutesRefused.description'),
          duration: 15_000,
        })
      },
      () => {},
    )
}

export function resetAppRouteNoticeForTests(): void {
  shown = false
}
