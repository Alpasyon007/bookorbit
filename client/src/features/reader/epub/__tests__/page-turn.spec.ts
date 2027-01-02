import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

interface Turner {
  readonly busy: boolean
  skip: () => void
  run: (turn: () => Promise<void>) => Promise<void>
  glide: (from: number, to: number, share: number, render: (value: number) => void) => Promise<void>
  replace: (element: HTMLElement, leave: Keyframe[] | null, enter: Keyframe[], change: () => Promise<void> | void) => Promise<void>
}

interface PagedRenderer extends HTMLElement {
  snap: (vx: number, vy: number) => void
}

interface FixedRenderer extends HTMLElement {
  open: (book: unknown) => void
  goTo: (target: { index: number }) => Promise<void>
  next: () => Promise<void>
  prev: () => Promise<void>
  index: number
}

function fakeAnimation() {
  let finish!: () => void
  const finished = new Promise<void>((resolve) => (finish = resolve))
  return { finished, finish: vi.fn<() => void>(() => finish()), cancel: vi.fn<() => void>() }
}

function touchEvent(type: string, x: number, y: number, timeStamp: number, fingers = 1) {
  const touch = { clientX: x, clientY: y, screenX: x, screenY: y }
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperties(event, {
    touches: { value: type === 'touchend' ? [] : Array.from({ length: fingers }, () => touch) },
    changedTouches: { value: [touch] },
    timeStamp: { value: timeStamp },
  })
  return event
}

let PageTurner: new () => Turner
let Paginator: new () => PagedRenderer
let FixedLayout: new () => FixedRenderer

beforeAll(async () => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Object.defineProperty(globalThis, 'visualViewport', { configurable: true, value: { scale: 1 } })
  const at = (file: string) => `../../../../../public/assets/foliate/${file}`
  ;({ PageTurner } = await import(/* @vite-ignore */ at('page-turn.js')))
  ;({ Paginator } = await import(/* @vite-ignore */ at('paginator.js')))
  ;({ FixedLayout } = await import(/* @vite-ignore */ at('fixed-layout.js')))
})

describe('PageTurner', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'performance'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('glides to the next page and lands exactly on it', async () => {
    const turner = new PageTurner()
    const positions: number[] = []
    const turn = turner.run(() => turner.glide(0, 400, 1, (value) => positions.push(value)))
    await vi.advanceTimersByTimeAsync(600)
    await turn

    expect(positions.length).toBeGreaterThan(5)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
    expect(positions.at(-1)).toBe(400)
    expect(turner.busy).toBe(false)
  })

  it('finishes a running turn at once and follows it with the next', async () => {
    const turner = new PageTurner()
    const log: string[] = []
    const first = turner.run(async () => {
      await turner.glide(0, 400, 1, () => {})
      log.push('first')
    })
    await vi.advanceTimersByTimeAsync(40)
    const second = turner.run(async () => {
      log.push('second')
    })
    // Only one turn waits, so a burst of taps does not run on after the reader stops.
    const third = turner.run(async () => {
      log.push('third')
    })
    await vi.advanceTimersByTimeAsync(0)
    await Promise.all([first, second, third])

    expect(log).toEqual(['first', 'second'])
  })

  it('takes turns again after one fails', async () => {
    const turner = new PageTurner()
    await expect(turner.run(() => Promise.reject(new Error('offline')))).rejects.toThrow('offline')
    const turn = vi.fn<() => Promise<void>>(async () => {})
    await turner.run(turn)

    expect(turn).toHaveBeenCalledOnce()
  })

  it('changes the page only while it is out of sight', async () => {
    const turner = new PageTurner()
    const element = document.createElement('div')
    const animations = [fakeAnimation(), fakeAnimation()]
    const queue = [...animations]
    element.animate = (() => queue.shift()) as unknown as typeof element.animate
    const opacities: string[] = []

    const turn = turner.run(() => turner.replace(element, [], [], () => void opacities.push(element.style.opacity)))
    await vi.advanceTimersByTimeAsync(0)
    expect(opacities).toEqual([])
    animations[0]!.finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(opacities).toEqual(['0'])
    expect(element.style.opacity).toBe('')
    animations[1]!.finish()
    await turn
    expect(animations[1]!.cancel).toHaveBeenCalled()
  })
})

describe('Paginator with a page turn style', () => {
  function swipe(paginator: PagedRenderer, from: number, to: number) {
    paginator.dispatchEvent(touchEvent('touchstart', from, 300, 0))
    const move = touchEvent('touchmove', to, 300, 40)
    if (from !== to) paginator.dispatchEvent(move)
    paginator.dispatchEvent(touchEvent('touchend', to, 300, 60))
  }

  it.each(['fade', 'none'])('leaves a tap and a swipe out of Foliate’s own snapping with %s', (style) => {
    const paginator = new Paginator()
    paginator.setAttribute('page-turn', style)
    const snap = vi.spyOn(paginator, 'snap').mockImplementation(() => {})
    const frame = vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
      callback(0)
      return 0
    })
    swipe(paginator, 200, 200)
    swipe(paginator, 300, 100)

    expect(snap).not.toHaveBeenCalled()
    frame.mockRestore()
  })
})

describe('FixedLayout with a page turn style', () => {
  async function openBook(style: string | null) {
    const renderer = new FixedLayout()
    if (style) renderer.setAttribute('page-turn', style)
    const sections = ['one', 'two'].map((id) => ({ id, load: async () => '' }))
    renderer.open({ rendition: { layout: 'pre-paginated', spread: 'none' }, sections, dir: 'ltr' })
    await renderer.goTo({ index: 0 })
    const turns = vi.fn<() => void>()
    renderer.addEventListener('turn', turns)
    return { renderer, turns }
  }

  it('announces a turn, and not one past the last page', async () => {
    const { renderer, turns } = await openBook('none')
    await renderer.next()
    await renderer.next()

    expect(renderer.index).toBe(1)
    expect(turns).toHaveBeenCalledOnce()
  })

  it('stays put when the turn is refused', async () => {
    const { renderer } = await openBook('none')
    renderer.addEventListener('turn', (event) => event.preventDefault())
    await renderer.next()

    expect(renderer.index).toBe(0)
  })

  it('turns as before without one', async () => {
    const { renderer, turns } = await openBook(null)
    await renderer.next()

    expect(renderer.index).toBe(1)
    expect(turns).not.toHaveBeenCalled()
  })
})
