import { computed, ref } from 'vue'
import { useEventListener } from '@vueuse/core'

/** A keyboard takes at least this much height; smaller changes are toolbars and rotation noise. */
const KEYBOARD_MIN_PX = 120

const NON_TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
  'button',
  'checkbox',
  'color',
  'date',
  'datetime-local',
  'file',
  'hidden',
  'image',
  'month',
  'radio',
  'range',
  'reset',
  'submit',
  'time',
  'week',
])

function opensKeyboard(element: EventTarget | null): boolean {
  if (!(element instanceof HTMLElement)) return false
  if (element.isContentEditable) return true
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled
  if (element instanceof HTMLInputElement) return !element.readOnly && !element.disabled && !NON_TEXT_INPUT_TYPES.has(element.type)
  return false
}

/**
 * True while the on-screen keyboard is up: a text field has focus and the viewport lost a keyboard's
 * height. The tab bar steps aside then, as native tab bars do, instead of riding up on the keyboard.
 */
export function useSoftKeyboardOpen() {
  const typing = ref(opensKeyboard(document.activeElement))
  const shrunk = ref(false)
  let width = window.innerWidth
  let tallest = window.innerHeight

  function measure() {
    if (window.innerWidth !== width) {
      width = window.innerWidth
      tallest = window.innerHeight
    }
    tallest = Math.max(tallest, window.innerHeight)
    const visual = window.visualViewport
    const overlaid = visual ? window.innerHeight - visual.height - visual.offsetTop : 0
    shrunk.value = tallest - window.innerHeight >= KEYBOARD_MIN_PX || overlaid >= KEYBOARD_MIN_PX
  }

  function handleFocusIn(event: FocusEvent) {
    typing.value = opensKeyboard(event.target)
    measure()
  }

  function handleFocusOut(event: FocusEvent) {
    typing.value = opensKeyboard(event.relatedTarget)
  }

  useEventListener(document, 'focusin', handleFocusIn)
  useEventListener(document, 'focusout', handleFocusOut)
  useEventListener(window, 'resize', measure)
  if (window.visualViewport) useEventListener(window.visualViewport, 'resize', measure)

  return computed(() => typing.value && shrunk.value)
}
