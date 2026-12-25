const REKA_LAYER = '[data-dismissable-layer]'
const SCRIM = '.bg-scrim, .bg-scrim-media'
const MODAL = '[aria-modal="true"]'

function isShown(element: HTMLElement): boolean {
  return (
    element.getClientRects().length > 0 &&
    getComputedStyle(element).pointerEvents !== 'none' &&
    element.dataset.state !== 'closed' &&
    element.closest('[class*="-leave-active"]') === null
  )
}

function shown(selector: string, root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(isShown)
}

function pressEscape(target: EventTarget): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
}

/** The backdrop of a hand-made dialog: around the panel, or beside it in a wrapper of their own. */
function scrimOf(surface: HTMLElement): HTMLElement | null {
  const around = surface.closest<HTMLElement>(SCRIM)
  if (around) return around
  const wrapper = surface.parentElement
  if (!wrapper || wrapper === document.body) return null
  return shown(SCRIM, wrapper).find((scrim) => scrim.parentElement === wrapper) ?? null
}

/** Closes the menu, sheet or dialog Reka UI has on top. True when one was open, even one that refuses to close. */
export function dismissRekaLayer(): boolean {
  const open = shown(REKA_LAYER).some((layer) => layer.querySelector('[role="tooltip"]') === null)
  // Reka listens on the window. Sent from inside the layer, the EPUB reader's own Escape shortcut would claim it first.
  if (open) pressEscape(window)
  return open
}

/**
 * Closes the topmost hand-made dialog the way a tap beside it does, so a dialog that guards unsaved
 * work still asks. One without a backdrop, filling a phone screen, gets Escape instead.
 */
export function dismissModal(): boolean {
  const surface = shown(`${SCRIM}, ${MODAL}`).at(-1)
  if (!surface) return false
  const scrim = scrimOf(surface)
  if (scrim) scrim.click()
  else pressEscape(surface)
  return true
}
