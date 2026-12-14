import { onScopeDispose, shallowReactive, toValue, watch, type MaybeRefOrGetter } from 'vue'
import type { ResolvedTheme } from '@bookorbit/types'
import { useThemeStore } from '@/stores/theme'
import { isNativeApp, nativePlugin } from '../platform'

/** Capacitor's built-in plugin. Its `DARK` style means light icons, for a dark page, and `LIGHT` the reverse. */
export const SYSTEM_BARS_PLUGIN = 'SystemBars'
/** The Android app's own: hides the bars for reading, a swipe from the edge showing them for a moment. */
export const IMMERSIVE_PLUGIN = 'BookOrbitImmersive'

export type SystemBarsStyle = 'DARK' | 'LIGHT'

export interface SystemBarsPlugin {
  setStyle(options: { style: SystemBarsStyle }): Promise<void>
}

export interface ImmersivePlugin {
  setImmersive(options: { immersive: boolean }): Promise<void>
}

function systemBarsPlugin(): SystemBarsPlugin | undefined {
  return isNativeApp() ? nativePlugin<SystemBarsPlugin>(SYSTEM_BARS_PLUGIN) : undefined
}

function immersivePlugin(): ImmersivePlugin | undefined {
  return isNativeApp() ? nativePlugin<ImmersivePlugin>(IMMERSIVE_PLUGIN) : undefined
}

export function systemBarsStyleFor(theme: ResolvedTheme): SystemBarsStyle {
  return theme === 'dark' ? 'DARK' : 'LIGHT'
}

type ThemeOverride = () => ResolvedTheme | null

const overrides = shallowReactive<ThemeOverride[]>([])

function overrideTheme(): ResolvedTheme | null {
  for (let index = overrides.length - 1; index >= 0; index--) {
    const theme = overrides[index]?.()
    if (theme) return theme
  }
  return null
}

let syncing = false

/** Keeps the status and navigation bar icons readable on the app theme as it changes. Inert in a browser; later calls do nothing. */
export function startSystemBarsSync(): void {
  if (syncing) return
  const plugin = systemBarsPlugin()
  if (!plugin) return
  syncing = true
  const themeStore = useThemeStore()
  watch(
    () => overrideTheme() ?? themeStore.resolvedTheme,
    (theme) => {
      plugin.setStyle({ style: systemBarsStyleFor(theme) }).catch(() => undefined)
    },
    { immediate: true },
  )
}

/** While the calling component lives, the bar icons suit `theme` rather than the app theme: for pages with a fixed backdrop of their own. */
export function useSystemBarsTheme(theme: MaybeRefOrGetter<ResolvedTheme | null>): void {
  const override: ThemeOverride = () => toValue(theme)
  overrides.push(override)
  onScopeDispose(() => {
    const index = overrides.indexOf(override)
    if (index >= 0) overrides.splice(index, 1)
  })
}

export function immersiveModeAvailable(): boolean {
  return immersivePlugin() !== undefined
}

/** Hides the status and navigation bars until called with `false`. False when the shell cannot. */
export async function setImmersiveMode(immersive: boolean): Promise<boolean> {
  const plugin = immersivePlugin()
  if (!plugin) return false
  try {
    await plugin.setImmersive({ immersive })
    return true
  } catch {
    return false
  }
}
