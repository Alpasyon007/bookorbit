import { computed, watch } from 'vue'
import { useLocalStorage, usePreferredReducedMotion } from '@vueuse/core'
import { useAuth } from '@/features/auth/composables/useAuth'
import type { FoliateRenderer } from '@/features/reader/epub/composables/useFoliate'
import type { PagePoint } from '@/features/reader/epub/composables/useFoliateInput'
import { isPageTurnStyle, isTapZoneLayout, tapActionAt, type PageTurnStyle, type TapZoneLayout } from '../lib/page-turning'

interface TurnableView {
  book?: { dir?: string | null }
  renderer?: FoliateRenderer & { getAttribute?: (name: string) => string | null }
  prev?: () => unknown
  next?: () => unknown
}

interface PageTurningOptions {
  view: () => unknown
  /** False in scrolled flow, which has no pages to turn. */
  isPaged: () => boolean
  /** Something the reader opened is over the page, so a tap puts it away wherever it lands. */
  isCovered: () => boolean
  /** Asked before every turn, however it started. False leaves the page where it is. */
  canTurn: () => boolean
  onTurn: () => void
  onControlsTap: () => void
}

/** How the app turns pages and what a tap does. Both suit the device in hand, so they are kept on it, per account. */
export function usePageTurnPreferences() {
  const { user } = useAuth()
  const storedStyle = useLocalStorage<string>(
    computed(() => `reader:app:page-turn:${user.value?.id}`),
    '',
    { writeDefaults: false },
  )
  const storedZones = useLocalStorage<string>(
    computed(() => `reader:app:tap-zones:${user.value?.id}`),
    '',
    { writeDefaults: false },
  )
  const motion = usePreferredReducedMotion()

  const turnStyle = computed<PageTurnStyle>(() => {
    if (isPageTurnStyle(storedStyle.value)) return storedStyle.value
    return motion.value === 'reduce' ? 'none' : 'slide'
  })
  const tapZones = computed<TapZoneLayout>(() => (isTapZoneLayout(storedZones.value) ? storedZones.value : 'sides'))

  function setTurnStyle(style: PageTurnStyle) {
    storedStyle.value = style
  }

  function setTapZones(layout: TapZoneLayout) {
    storedZones.value = layout
  }

  return { turnStyle, tapZones, setTurnStyle, setTapZones }
}

/** Turns the pages of an ebook in the app, by tap or by swipe. */
export function usePageTurning(options: PageTurningOptions) {
  const { turnStyle, tapZones, setTurnStyle, setTapZones } = usePageTurnPreferences()

  function handleTurn(event: Event) {
    if (options.canTurn()) options.onTurn()
    else event.preventDefault()
  }

  /** Called as each chapter loads, and the same listener is only ever added once. */
  function attach(renderer: FoliateRenderer) {
    renderer.setAttribute('page-turn', turnStyle.value)
    renderer.addEventListener?.('turn', handleTurn)
  }

  watch(turnStyle, (style) => {
    ;(options.view() as TurnableView | null)?.renderer?.setAttribute('page-turn', style)
  })

  function handlePageTap({ x, y }: PagePoint) {
    const view = options.view() as TurnableView | null
    if (!view || options.isCovered() || !options.isPaged()) return options.onControlsTap()
    const rtl = view.book?.dir === 'rtl' || view.renderer?.getAttribute?.('dir') === 'rtl'
    const action = tapActionAt(tapZones.value, x / window.innerWidth, y / window.innerHeight, rtl)
    if (action === 'next') view.next?.()
    else if (action === 'back') view.prev?.()
    else options.onControlsTap()
  }

  return { turnStyle, tapZones, setTurnStyle, setTapZones, attach, handlePageTap }
}
