interface CapacitorGlobal {
  isNativePlatform?: () => boolean
  getPlatform?: () => string
  Plugins?: Record<string, unknown>
}

function capacitor(): CapacitorGlobal | undefined {
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor
}

/** True inside the BookOrbit++ Android shell, whose native bridge is injected into the server's pages. */
export function isNativeApp(): boolean {
  return capacitor()?.isNativePlatform?.() === true
}

/** A plugin registered by the Android shell, or undefined in a browser or an older shell. */
export function nativePlugin<T>(name: string): T | undefined {
  return capacitor()?.Plugins?.[name] as T | undefined
}
