import { isNativeApp } from './platform'

/** The Android shell's own scheme; it loads the server's callback page with the same query. */
export const APP_OIDC_RESUME_URL = 'app.bookorbitpp.android://oauth2-callback'

/**
 * A sign-in with a provider that refuses embedded WebViews (Google) runs in a Custom Tab, so the
 * provider redirects the browser, not the app, to the server's callback page. The PKCE verifier is
 * in the app's session storage, keyed by state as `useOidc` stores it; this page has none. That
 * pairing, on Android outside the app, means the code belongs to the app: returns the link that
 * hands it over, or null.
 */
export function oidcAppHandoffUrl(
  search: string = window.location.search,
  storage: Pick<Storage, 'getItem'> = sessionStorage,
  userAgent: string = navigator.userAgent,
): string | null {
  if (isNativeApp() || !/\bAndroid\b/i.test(userAgent)) return null
  const params = new URLSearchParams(search)
  const state = params.get('state')
  if (!state || (!params.get('code') && !params.get('error'))) return null
  if (storage.getItem(`oidc_pkce_${state}`) !== null) return null
  return `${APP_OIDC_RESUME_URL}?${params.toString()}`
}
