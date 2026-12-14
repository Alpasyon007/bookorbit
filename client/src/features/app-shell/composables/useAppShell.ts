import { isBundledApp } from '@/features/native/net/server-origin'
import { startSystemBarsSync } from '@/features/native/system-bars/systemBars'
// Global, not per layout: sign-in and reader pages live outside AppLayout and pad by the same safe areas.
import '../app-shell.css'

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

/**
 * Lets the shell's global styles (safe areas, no tap highlight, no rubber band) apply from the first paint,
 * and keeps the status bar icons on the app theme from then on. main.ts calls it at boot, after Pinia is installed.
 */
export function markAppShellDocument(): void {
  if (typeof document === 'undefined' || !isAppShellActive()) return
  document.documentElement.setAttribute('data-app-shell', '')
  startSystemBarsSync()
}

export function useAppShell() {
  const active = isAppShellActive()
  if (active) markAppShellDocument()
  return { active }
}
