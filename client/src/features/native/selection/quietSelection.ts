import { onScopeDispose } from 'vue'
import { isNativeApp, nativePlugin } from '../platform'

/** The Android app's own: starts text selection without the system's floating toolbar. */
export const QUIET_SELECTION_PLUGIN = 'BookOrbitSelection'

export interface QuietSelectionPlugin {
  setQuiet(options: { quiet: boolean }): Promise<void>
}

const state = { readers: 0, editing: false, sent: false }

function quietSelectionPlugin(): QuietSelectionPlugin | undefined {
  return isNativeApp() ? nativePlugin<QuietSelectionPlugin>(QUIET_SELECTION_PLUGIN) : undefined
}

/** Inputs that take typed text, where Paste matters; sliders, switches and buttons do not. */
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number'])

function isEditable(element: Element | null): boolean {
  if (element instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(element.type)
  return element instanceof HTMLTextAreaElement || (element instanceof HTMLElement && element.isContentEditable)
}

function sync() {
  const quiet = state.readers > 0 && !state.editing
  if (quiet === state.sent) return
  state.sent = quiet
  quietSelectionPlugin()
    ?.setQuiet({ quiet })
    .catch(() => undefined)
}

// Focus moving between two fields fires focusout then focusin in one task; settle once both have run.
function handleFocusChange() {
  queueMicrotask(() => {
    state.editing = state.readers > 0 && isEditable(document.activeElement)
    sync()
  })
}

/**
 * While the calling reader lives, selecting book text in the Android app shows the reader's own menu
 * without the system toolbar (Copy, Share, Select all) over it. A text field in focus gets the toolbar
 * back, so long-press Paste still works there. Inert in a browser.
 */
export function useQuietTextSelection(): void {
  if (!quietSelectionPlugin()) return
  if (state.readers++ === 0) {
    state.editing = isEditable(document.activeElement)
    document.addEventListener('focusin', handleFocusChange)
    document.addEventListener('focusout', handleFocusChange)
  }
  sync()

  onScopeDispose(() => {
    if (--state.readers === 0) {
      document.removeEventListener('focusin', handleFocusChange)
      document.removeEventListener('focusout', handleFocusChange)
      state.editing = false
    }
    sync()
  })
}
