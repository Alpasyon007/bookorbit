import { isNativeApp } from './platform'

/** The Android app's own scheme; the app opens its local callback page with the same query. */
export const APP_OIDC_RESUME_URL = 'app.bookorbitpp.android://oauth2-callback'

/** The app's WebView appends this to its user agent. */
const APP_WEBVIEW_USER_AGENT = /\bBookOrbitPP-Android\b/

/**
 * The app signs in from its local page, but the provider redirects to the server's callback page.
 * The app normally carries that redirect back to its own page. When it cannot, the server's page
 * opens: in a Custom Tab for a provider that refuses embedded WebViews (Google), or in the app's
 * WebView itself. The PKCE verifier is in the app's session storage, keyed by state as `useOidc`
 * stores it; this page has none. That pairing, on Android outside the app's local page, means the
 * code belongs to the app: returns the link that hands it over, or null.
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

/** True in the app's own WebView, which follows the app's scheme without a tap; a browser needs one. */
export function canResumeWithoutTap(userAgent: string = navigator.userAgent): boolean {
  return APP_WEBVIEW_USER_AGENT.test(userAgent)
}
