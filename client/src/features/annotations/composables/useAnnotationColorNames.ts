import { ref } from 'vue'
import {
  ANNOTATION_COLOR_NAME_MAX_ENTRIES,
  ANNOTATION_COLOR_NAME_MAX_LENGTH,
  ANNOTATION_HIGHLIGHT_COLORS,
  type AnnotationColorNamePreferences,
} from '@bookorbit/types'
import { api, getAccessToken } from '@/lib/api'
import { createRequestGeneration } from '@/lib/async'

const ENDPOINT = '/api/v1/user-preferences/annotation-colors'
const COLOR_KEY = /^#[0-9A-F]{6}$/

/** Colour names are stored under the uppercase `#RRGGBB` the server keys them by. */
export function colorNameKey(hex: string): string | null {
  const key = hex.trim().toUpperCase()
  return COLOR_KEY.test(key) ? key : null
}

/** Keeps only well-formed, non-blank names, trimmed and capped to what the server accepts. */
export function normalizeColorNames(input: Record<string, string>): Record<string, string> {
  const normalized: Record<string, string> = {}
  for (const [hex, label] of Object.entries(input)) {
    const key = colorNameKey(hex)
    const name = label.trim().slice(0, ANNOTATION_COLOR_NAME_MAX_LENGTH)
    if (!key || name === '') continue
    normalized[key] = name
  }
  return normalized
}

/**
 * Who the cached names belong to: the session token's subject. Read from the token rather than from
 * `useAuth`, which pulls in the router and every route with it, far too much for a colour label.
 */
function sessionSubject(): string | null {
  const payload = getAccessToken()?.split('.')[1]
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    const sub: unknown = (JSON.parse(atob(padded)) as { sub?: unknown }).sub
    return typeof sub === 'number' || typeof sub === 'string' ? String(sub) : null
  } catch {
    return null
  }
}

const names = ref<Record<string, string>>({})
const isLoading = ref(false)
const isSaving = ref(false)

let loadedFor: string | null = null
let inFlight: Promise<boolean> | null = null
const generation = createRequestGeneration()

/** Another account signed in: the names on screen are not theirs. */
function forgetNames() {
  generation.invalidate()
  inFlight = null
  loadedFor = null
  names.value = {}
  isLoading.value = false
}

async function fetchNames(subject: string): Promise<boolean> {
  const request = generation.begin()
  isLoading.value = true
  try {
    const response = await api(ENDPOINT)
    if (!response.ok || !generation.isCurrent(request)) return false
    const body = (await response.json()) as { settings?: Partial<AnnotationColorNamePreferences> }
    if (!generation.isCurrent(request)) return false
    names.value = normalizeColorNames(body.settings?.names ?? {})
    loadedFor = subject
    return true
  } catch {
    return false
  } finally {
    if (generation.isCurrent(request)) isLoading.value = false
  }
}

/**
 * A reader's own names for highlight colours ("Quotes", "Questions"), shared by every view that
 * shows a colour. Loaded once per account; a server that keeps the route to attested apps simply
 * leaves the built-in names in place.
 */
export function useAnnotationColorNames() {
  async function load(): Promise<boolean> {
    const subject = sessionSubject()
    if (subject === null || isSaving.value) return false
    if (loadedFor === subject) return true
    if (loadedFor !== null) forgetNames()
    inFlight ??= fetchNames(subject).finally(() => {
      inFlight = null
    })
    return inFlight
  }

  /** The reader's name for a colour, or null when they have not named it. */
  function customName(hex: string): string | null {
    const key = colorNameKey(hex)
    return key ? (names.value[key] ?? null) : null
  }

  /** The reader's name, else the palette's translated name, else the hex itself. */
  function displayName(hex: string, translate: (key: string) => string): string {
    const custom = customName(hex)
    if (custom) return custom
    const key = colorNameKey(hex)
    const builtIn = key ? ANNOTATION_HIGHLIGHT_COLORS.find((color) => color.hex.toUpperCase() === key) : undefined
    return builtIn ? translate(`annotations.colors.${builtIn.name}`) : hex
  }

  async function save(next: Record<string, string>): Promise<boolean> {
    const subject = sessionSubject()
    if (subject === null || isSaving.value) return false
    const normalized = normalizeColorNames(next)
    if (Object.keys(normalized).length > ANNOTATION_COLOR_NAME_MAX_ENTRIES) return false
    const request = generation.begin()
    const previous = names.value
    names.value = normalized
    isSaving.value = true
    try {
      const response = await api(ENDPOINT, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: { names: normalized } } satisfies { settings: AnnotationColorNamePreferences }),
      })
      if (!generation.isCurrent(request)) return false
      if (!response.ok) {
        names.value = previous
        return false
      }
      loadedFor = subject
      return true
    } catch {
      if (generation.isCurrent(request)) names.value = previous
      return false
    } finally {
      if (generation.isCurrent(request)) isSaving.value = false
    }
  }

  return { names, isLoading, isSaving, load, save, customName, displayName }
}
