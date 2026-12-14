import type { StoryGuideFixTarget } from '@bookorbit/types'

const encoder = new TextEncoder()

/** The UTF-8 size of a value's JSON, as the server measures `data`. */
export function jsonByteLength(value: unknown): number {
  return encoder.encode(JSON.stringify(value)).length
}

/**
 * The value `build` makes from the target with as many of its names as keep it within `maxBytes`,
 * first names first; null when even no names are too many.
 */
export function fitTarget<T>(target: StoryGuideFixTarget, build: (target: StoryGuideFixTarget) => T, maxBytes: number): T | null {
  const names: string[] = []
  let fitted = build({ key: target.key, names })
  if (jsonByteLength(fitted) > maxBytes) return null
  for (const name of target.names) {
    const next = build({ key: target.key, names: [...names, name] })
    if (jsonByteLength(next) > maxBytes) break
    names.push(name)
    fitted = next
  }
  return fitted
}
