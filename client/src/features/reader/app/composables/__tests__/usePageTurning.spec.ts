import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, type EffectScope } from 'vue'
import type { FoliateRenderer } from '@/features/reader/epub/composables/useFoliate'
import { usePageTurning } from '../usePageTurning'

vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: ref({ id: 7 }) }) }))

let scope: EffectScope

function setUp({ isPaged = true, isCovered = false, canTurn = true, dir = 'ltr' } = {}) {
  const renderer = document.createElement('div') as unknown as FoliateRenderer & HTMLElement
  const view = { book: { dir }, renderer, next: vi.fn<() => void>(), prev: vi.fn<() => void>() }
  const onTurn = vi.fn<() => void>()
  const onControlsTap = vi.fn<() => void>()
  const turning = scope.run(() =>
    usePageTurning({ view: () => view, isPaged: () => isPaged, isCovered: () => isCovered, canTurn: () => canTurn, onTurn, onControlsTap }),
  )!
  const tap = (x: number, y = 0.5) => turning.handlePageTap({ x: x * window.innerWidth, y: y * window.innerHeight })
  return { turning, renderer, view, onTurn, onControlsTap, tap }
}

describe('usePageTurning', () => {
  beforeEach(() => {
    scope = effectScope()
    localStorage.clear()
  })

  afterEach(() => {
    scope.stop()
    vi.unstubAllGlobals()
  })

  it('turns pages from the sides and shows the controls from the middle', () => {
    const { view, onControlsTap, tap } = setUp()
    tap(0.9)
    expect(view.next).toHaveBeenCalledOnce()
    tap(0.1)
    expect(view.prev).toHaveBeenCalledOnce()
    expect(onControlsTap).not.toHaveBeenCalled()
    tap(0.5)
    expect(onControlsTap).toHaveBeenCalledOnce()
  })

  it('swaps the sides for a book read right to left', () => {
    const { view, tap } = setUp({ dir: 'rtl' })
    tap(0.1)

    expect(view.next).toHaveBeenCalledOnce()
  })

  it.each([
    ['something is open over the page', { isCovered: true }],
    ['the text scrolls', { isPaged: false }],
  ])('hands every tap to the controls while %s', (_, options) => {
    const { view, onControlsTap, tap } = setUp(options)
    tap(0.9)
    tap(0.1)

    expect(view.next).not.toHaveBeenCalled()
    expect(view.prev).not.toHaveBeenCalled()
    expect(onControlsTap).toHaveBeenCalledTimes(2)
  })

  it('remembers the choices for this account and applies the style to the open book', async () => {
    const { turning, renderer, view, tap } = setUp()
    turning.attach(renderer)
    expect(renderer.getAttribute('page-turn')).toBe('slide')

    turning.setTurnStyle('fade')
    turning.setTapZones('off')
    await nextTick()
    tap(0.9)

    expect(renderer.getAttribute('page-turn')).toBe('fade')
    expect(view.next).not.toHaveBeenCalled()
    expect(localStorage.getItem('reader:app:page-turn:7')).toBe('fade')
    expect(localStorage.getItem('reader:app:tap-zones:7')).toBe('off')
  })

  it('skips the animation by default when the device asks for less motion', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    expect(setUp().turning.turnStyle.value).toBe('none')
  })

  it('asks before each turn, once per renderer however often it is attached', () => {
    const allowed = setUp()
    allowed.turning.attach(allowed.renderer)
    allowed.turning.attach(allowed.renderer)
    expect(allowed.renderer.dispatchEvent(new Event('turn', { cancelable: true }))).toBe(true)
    expect(allowed.onTurn).toHaveBeenCalledOnce()

    const blocked = setUp({ canTurn: false })
    blocked.turning.attach(blocked.renderer)
    expect(blocked.renderer.dispatchEvent(new Event('turn', { cancelable: true }))).toBe(false)
    expect(blocked.onTurn).not.toHaveBeenCalled()
  })
})
