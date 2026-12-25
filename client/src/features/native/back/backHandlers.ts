import { onActivated, onDeactivated, onScopeDispose } from 'vue'

/** Closes what the component has open and returns true, or returns false to let Back carry on. */
export type BackHandler = () => boolean

/** `dialog` covers everything else on the page; a `panel` or mode can itself have a dialog open over it. */
export type BackLayer = 'dialog' | 'panel'

const stacks: Record<BackLayer, BackHandler[]> = { dialog: [], panel: [] }

/**
 * Lets the calling component act on the Android Back button, latest caller first. Not needed for a
 * Reka UI layer or a dialog whose backdrop closes it: Back already closes those.
 */
export function useBackHandler(handler: BackHandler, layer: BackLayer = 'panel'): void {
  const handlers = stacks[layer]
  let active = true
  const guarded: BackHandler = () => active && handler()
  handlers.push(guarded)
  onActivated(() => (active = true))
  onDeactivated(() => (active = false))
  onScopeDispose(() => handlers.splice(handlers.indexOf(guarded), 1))
}

/** True when a handler closed something. */
export function runBackHandlers(layer: BackLayer): boolean {
  const handlers = stacks[layer]
  for (let index = handlers.length - 1; index >= 0; index--) {
    if (handlers[index]?.()) return true
  }
  return false
}
