import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useCommandPalette } from '@/features/command-palette/composables/useCommandPalette'
import AppTabBar from '../components/AppTabBar.vue'
import { setAppTabBadge } from '../composables/useAppTabBadges'

const Page = { template: '<div />' }

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'dashboard', component: Page },
      { path: '/libraries', name: 'libraries', component: Page },
      { path: '/library/:id', name: 'library', component: Page },
      { path: '/downloads', name: 'offline-downloads', component: Page },
      { path: '/more', name: 'app-more', component: Page },
      { path: '/statistics', name: 'statistics', component: Page },
      { path: '/book/:bookId', name: 'book-detail', component: Page },
      { path: '/scan/page', name: 'camera-scan-page', component: Page, meta: { appTabBar: false } },
      { path: '/read/:bookId/:fileId', name: 'reader', component: Page },
      { path: '/login', name: 'login', component: Page, meta: { public: true } },
    ],
  })
}

let wrapper: VueWrapper | null = null

async function mountAt(path: string) {
  const router = makeRouter()
  await router.push(path)
  await router.isReady()
  wrapper = mount(AppTabBar, { global: { plugins: [router] } })
  return { wrapper, router }
}

function tab(id: string) {
  return wrapper!.get(`[data-testid="app-tab-${id}"]`)
}

function activeTabs() {
  return wrapper!.findAll('[data-active="true"]').map((element) => element.attributes('data-testid'))
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  useCommandPalette().closePalette()
  for (const id of ['home', 'library', 'search', 'downloads', 'more'] as const) setAppTabBadge(id, null)
  vi.restoreAllMocks()
})

describe('AppTabBar', () => {
  it('shows Home, Library, Search, Downloads and More, linking each page tab to its root', async () => {
    await mountAt('/')

    expect(wrapper!.findAll('li').map((item) => item.text())).toEqual(['Home', 'Library', 'Search', 'Downloads', 'More'])
    expect(tab('home').attributes('href')).toBe('/')
    expect(tab('library').attributes('href')).toBe('/libraries')
    expect(tab('downloads').attributes('href')).toBe('/downloads')
    expect(tab('more').attributes('href')).toBe('/more')
    expect(tab('search').element.tagName).toBe('BUTTON')
  })

  it.each([
    ['/', 'app-tab-home'],
    ['/libraries', 'app-tab-library'],
    ['/library/4', 'app-tab-library'],
    ['/downloads', 'app-tab-downloads'],
    ['/more', 'app-tab-more'],
    ['/statistics', 'app-tab-more'],
  ])('marks the tab that owns %s as the current page', async (path, expected) => {
    await mountAt(path)

    expect(activeTabs()).toEqual([expected])
    expect(wrapper!.get(`[data-testid="${expected}"]`).attributes('aria-current')).toBe('page')
  })

  it('keeps the tab a shared page was opened from', async () => {
    const { router } = await mountAt('/libraries')

    await router.push('/book/12')
    await flushPromises()

    expect(activeTabs()).toEqual(['app-tab-library'])
  })

  it.each(['/read/3/9', '/login', '/scan/page'])('hides on %s and stops lifting floating players', async (path) => {
    await mountAt(path)

    expect(wrapper!.find('[data-testid="app-tab-bar"]').exists()).toBe(false)
    expect(document.documentElement.hasAttribute('data-app-tabbar')).toBe(false)
  })

  it('tells floating players to clear it while it shows', async () => {
    await mountAt('/')

    expect(document.documentElement.hasAttribute('data-app-tabbar')).toBe(true)
    wrapper!.unmount()
    wrapper = null
    expect(document.documentElement.hasAttribute('data-app-tabbar')).toBe(false)
  })

  it('shows a count badge and reads its label to screen readers', async () => {
    await mountAt('/')
    setAppTabBadge('downloads', { value: 3, label: '3 downloading' })
    await flushPromises()

    const badge = tab('downloads').get('[data-testid="app-tab-badge"]')
    expect(badge.text()).toBe('3')
    expect(badge.attributes('aria-hidden')).toBe('true')
    expect(tab('downloads').get('.sr-only').text()).toBe('3 downloading')
  })

  it('shows a plain dot for a badge without a count and clears it again', async () => {
    await mountAt('/')
    setAppTabBadge('more', {})
    await flushPromises()

    expect(tab('more').get('[data-testid="app-tab-badge"]').text()).toBe('')

    setAppTabBadge('more', null)
    await flushPromises()
    expect(tab('more').find('[data-testid="app-tab-badge"]').exists()).toBe(false)
  })

  it('opens search full screen from the Search tab and lights it while open', async () => {
    await mountAt('/')

    await tab('search').trigger('click')

    expect(useCommandPalette().isOpen.value).toBe(true)
    expect(activeTabs()).toEqual(['app-tab-search'])
    expect(tab('search').attributes('aria-expanded')).toBe('true')
  })

  it('pushes from Home, replaces between other tab roots, and scrolls to the top on a second tap', async () => {
    const { router } = await mountAt('/')
    const push = vi.spyOn(router, 'push')
    const replace = vi.spyOn(router, 'replace')

    await tab('library').trigger('click')
    await flushPromises()
    expect(push).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.name).toBe('libraries')

    await tab('downloads').trigger('click')
    await flushPromises()
    expect(replace).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.name).toBe('offline-downloads')

    await tab('downloads').trigger('click')
    expect(wrapper!.emitted('reselect')).toEqual([['downloads']])
  })

  it('steps back instead of stacking a copy of the page right behind', async () => {
    const { router } = await mountAt('/')
    await tab('library').trigger('click')
    await flushPromises()
    vi.spyOn(router.options.history, 'state', 'get').mockReturnValue({ back: '/' })
    const back = vi.spyOn(router, 'back').mockImplementation(() => {})

    await tab('home').trigger('click')

    expect(back).toHaveBeenCalledTimes(1)
  })

  it('closes search when a page tab is chosen', async () => {
    await mountAt('/')
    await tab('search').trigger('click')

    await tab('library').trigger('click')

    expect(useCommandPalette().isOpen.value).toBe(false)
  })

  it('steps aside while the on-screen keyboard is up', async () => {
    await mountAt('/')
    const input = document.createElement('input')
    document.body.append(input)
    const height = window.innerHeight

    input.focus()
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: height - 300 })
    window.dispatchEvent(new Event('resize'))
    await flushPromises()
    expect(wrapper!.find('[data-testid="app-tab-bar"]').exists()).toBe(false)

    Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
    window.dispatchEvent(new Event('resize'))
    input.blur()
    input.remove()
    await flushPromises()
    expect(wrapper!.find('[data-testid="app-tab-bar"]').exists()).toBe(true)
  })
})
