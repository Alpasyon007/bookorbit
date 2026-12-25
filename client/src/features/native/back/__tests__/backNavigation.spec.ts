import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, KeepAlive, nextTick, ref } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { DialogContent, DialogDescription, DialogRoot, DialogTitle } from 'reka-ui'
import { createRouter, createWebHistory, type Router } from 'vue-router'
import { useBackHandler, type BackHandler, type BackLayer } from '../backHandlers'
import { goBack, startBackNavigation, type BackPlugin } from '../backNavigation'

const Page = { template: '<div />' }
const mounted: VueWrapper[] = []
const leaveApp = vi.fn<() => void>()
let router: Router

function track(wrapper: VueWrapper) {
  mounted.push(wrapper)
  return wrapper
}

function mountHandler(handler: BackHandler, layer?: BackLayer) {
  return track(
    mount(
      defineComponent({
        setup() {
          useBackHandler(handler, layer)
          return () => h('div')
        },
      }),
    ),
  )
}

function addOverlay(html: string) {
  document.body.insertAdjacentHTML('beforeend', html)
  return document.body.lastElementChild as HTMLElement
}

async function back() {
  goBack(router, leaveApp)
  // jsdom steps through history on a timer, as a browser does.
  await new Promise((resolve) => setTimeout(resolve, 20))
  await flushPromises()
}

beforeEach(() => {
  // jsdom lays nothing out, so every element would count as hidden.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
  window.history.replaceState(null, '', '/')
  router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/', name: 'dashboard', component: Page },
      { path: '/libraries', name: 'libraries', component: Page },
      { path: '/book/:bookId', name: 'book-detail', component: Page },
      { path: '/login', name: 'login', component: Page, meta: { public: true } },
      { path: '/forgot-password', name: 'forgot-password', component: Page, meta: { public: true } },
    ],
  })
})

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  router.options.history.destroy()
  document.body.innerHTML = ''
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
  leaveApp.mockReset()
  vi.restoreAllMocks()
})

describe('goBack through pages', () => {
  it('goes to the previous page instead of leaving', async () => {
    await router.push('/')
    await router.push('/libraries')
    await router.push('/book/7')

    await back()
    expect(router.currentRoute.value.path).toBe('/libraries')
    await back()
    expect(router.currentRoute.value.path).toBe('/')
    expect(leaveApp).not.toHaveBeenCalled()
  })

  it('leaves the app from Home, whatever came before it', async () => {
    await router.push('/book/7')
    await router.push('/')

    await back()

    expect(leaveApp).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('goes Home from a page the app was opened on', async () => {
    await router.replace('/book/7')

    await back()

    expect(router.currentRoute.value.path).toBe('/')
    expect(leaveApp).not.toHaveBeenCalled()
  })

  it('does not return to the login page once signed in', async () => {
    await router.push('/login')
    await router.push('/book/7')

    await back()

    expect(router.currentRoute.value.path).toBe('/')
  })

  it('steps between signed-out pages, and leaves from login', async () => {
    await router.push('/login')
    await router.push('/forgot-password')

    await back()
    expect(router.currentRoute.value.path).toBe('/login')
    await back()
    expect(leaveApp).toHaveBeenCalledOnce()
  })
})

describe('goBack with something open', () => {
  beforeEach(async () => {
    await router.push('/libraries')
    await router.push('/book/7')
  })

  it('closes a Reka UI dialog and stays on the page', async () => {
    const open = ref(true)
    track(
      mount(
        defineComponent({
          setup: () => () =>
            h(DialogRoot, { open: open.value, 'onUpdate:open': (value: boolean) => (open.value = value) }, () =>
              h(DialogContent, null, () => [h(DialogTitle, () => 'Title'), h(DialogDescription, () => 'Text')]),
            ),
        }),
        { attachTo: document.body },
      ),
    )
    await flushPromises()

    await back()
    expect(open.value).toBe(false)
    expect(router.currentRoute.value.path).toBe('/book/7')

    await back()
    expect(router.currentRoute.value.path).toBe('/libraries')
  })

  it('ignores a tooltip', async () => {
    addOverlay('<div data-dismissable-layer data-state="instant-open"><span role="tooltip">Hint</span></div>')
    await back()
    expect(router.currentRoute.value.path).toBe('/libraries')
  })

  it.each([
    ['the backdrop around the panel', '<div class="fixed bg-scrim" data-scrim><div role="dialog" aria-modal="true"></div></div>'],
    [
      'the backdrop beside the panel',
      '<div class="fixed"><button class="bg-scrim" data-scrim></button><div role="dialog" aria-modal="true"></div></div>',
    ],
    ['a media backdrop', '<div class="fixed bg-scrim-media" data-scrim></div>'],
  ])('taps %s', async (_case, html) => {
    const overlay = addOverlay(html)
    const scrim = overlay.matches('[data-scrim]') ? overlay : overlay.querySelector('[data-scrim]')!
    const tapped = vi.fn<(event: Event) => void>()
    scrim.addEventListener('click', tapped)

    await back()

    expect(tapped).toHaveBeenCalledOnce()
    expect(tapped.mock.calls[0]?.[0].target).toBe(scrim)
    expect(router.currentRoute.value.path).toBe('/book/7')
  })

  it('sends Escape to a full-screen modal, not a tap to an unrelated backdrop beneath it', async () => {
    const below = addOverlay('<div class="fixed bg-scrim"></div>')
    const modal = addOverlay('<div role="dialog" aria-modal="true"></div>')
    const tapped = vi.fn<() => void>()
    const pressed = vi.fn<(event: KeyboardEvent) => void>()
    below.addEventListener('click', tapped)
    modal.addEventListener('keydown', pressed)

    await back()

    expect(tapped).not.toHaveBeenCalled()
    expect(pressed.mock.calls[0]?.[0].key).toBe('Escape')
  })

  it('skips an overlay that is already closing or lets touches through', async () => {
    addOverlay('<div class="fixed bg-scrim fade-leave-active"></div>')
    addOverlay('<div class="fixed bg-scrim" style="pointer-events: none"></div>')
    await back()
    expect(router.currentRoute.value.path).toBe('/libraries')
  })
})

describe('useBackHandler', () => {
  beforeEach(async () => {
    await router.push('/libraries')
    await router.push('/book/7')
  })

  it('asks the latest handler first and stops at the one that acts', async () => {
    const page = vi.fn<BackHandler>(() => true)
    const panel = vi.fn<BackHandler>(() => true)
    mountHandler(page)
    const top = mountHandler(panel)

    await back()
    expect(panel).toHaveBeenCalledOnce()
    expect(page).not.toHaveBeenCalled()

    top.unmount()
    await back()
    expect(panel).toHaveBeenCalledOnce()
    expect(page).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.path).toBe('/book/7')
  })

  it('closes a dialog over a panel before the panel, and a dialog of its own before either', async () => {
    const calls: string[] = []
    let dialogOpen = true
    mountHandler(() => {
      calls.push('dialog')
      const closed = dialogOpen
      dialogOpen = false
      return closed
    }, 'dialog')
    mountHandler(() => calls.push('panel') > 0)
    const scrim = addOverlay('<div class="fixed bg-scrim"></div>')
    scrim.addEventListener('click', () => {
      calls.push('scrim')
      scrim.remove()
    })

    await back()
    expect(calls.splice(0)).toEqual(['dialog'])
    await back()
    expect(calls.splice(0)).toEqual(['dialog', 'scrim'])
    await back()
    expect(calls).toEqual(['dialog', 'panel'])
  })

  it('moves on when no handler has anything to close', async () => {
    mountHandler(() => false)
    await back()
    expect(router.currentRoute.value.path).toBe('/libraries')
  })

  it('is silent while its page is kept alive in the background', async () => {
    const handler = vi.fn<BackHandler>(() => true)
    const Panel = defineComponent({
      setup() {
        useBackHandler(handler)
        return () => h('div')
      },
    })
    const visible = ref(true)
    track(mount(defineComponent({ setup: () => () => h(KeepAlive, null, () => (visible.value ? h(Panel) : null)) })))
    visible.value = false
    await nextTick()

    await back()
    expect(handler).not.toHaveBeenCalled()

    visible.value = true
    await nextTick()
    await back()
    expect(handler).toHaveBeenCalledOnce()
  })
})

describe('startBackNavigation', () => {
  it('does nothing in a browser', () => {
    expect(() => startBackNavigation(router)).not.toThrow()
  })

  it('listens to the app and tells it when to leave', async () => {
    const plugin = {
      addListener: vi.fn<BackPlugin['addListener']>(),
      leaveApp: vi.fn<BackPlugin['leaveApp']>().mockResolvedValue(undefined),
    }
    ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { BookOrbitBack: plugin } }
    await router.push('/')

    startBackNavigation(router)
    expect(plugin.addListener).toHaveBeenCalledWith('back', expect.any(Function))
    plugin.addListener.mock.calls[0]?.[1]()

    expect(plugin.leaveApp).toHaveBeenCalledOnce()
  })
})
