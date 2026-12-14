import { isNativeApp } from '../platform'

interface BookOrbitPpGlobal {
  server: string | null
  instanceId: string | null
  appVersion: string
}

function appGlobal(): BookOrbitPpGlobal | undefined {
  return (window as unknown as { __BOOKORBITPP__?: BookOrbitPpGlobal }).__BOOKORBITPP__
}

/** True when this client was built into the Android app and is running there. */
export function isBundledApp(): boolean {
  return import.meta.env.MODE === 'app' && isNativeApp()
}

/** The chosen server's origin in the Android app, injected before the page loads; null in a browser. */
export function nativeServerOrigin(): string | null {
  return appGlobal()?.server ?? null
}

/** The chosen server's instance id in the Android app, or null. */
export function nativeServerInstanceId(): string | null {
  return appGlobal()?.instanceId ?? null
}

/**
 * An absolute server URL for a path. The app answers relative `/api` requests itself, but a socket,
 * a link shown to the user or an address handed to another app needs the server's real address.
 */
export function serverUrl(path: string): string {
  const origin = nativeServerOrigin()
  return origin ? `${origin}${path}` : path
}

/** The server's origin: the chosen server in the app, the page's own origin in a browser. */
export function serverOrigin(): string {
  return nativeServerOrigin() ?? window.location.origin
}
