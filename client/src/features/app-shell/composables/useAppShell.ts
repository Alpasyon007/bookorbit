import { isBundledApp } from '@/features/native/net/server-origin'

/** Development only: set to `1` in localStorage to preview the app navigation in a browser. */
const DEV_PREVIEW_KEY = 'bookorbitpp:app-shell'

function devPreviewRequested(): boolean {
  if (!import.meta.env.DEV) return false
  try {
    return window.localStorage.getItem(DEV_PREVIEW_KEY) === '1'
  } catch {
    return false
  }
}

/** True when the app navigation (bottom tabs, More page, no sidebar) replaces the web shell. Fixed for the page's life. */
export function isAppShellActive(): boolean {
  return isBundledApp() || devPreviewRequested()
}

/** Lets the shell's global styles (safe areas, no tap highlight, no rubber band) apply from the first paint. */
export function markAppShellDocument(): void {
  if (typeof document !== 'undefined' && isAppShellActive()) document.documentElement.setAttribute('data-app-shell', '')
}

export function useAppShell() {
  const active = isAppShellActive()
  if (active) markAppShellDocument()
  return { active }
}
