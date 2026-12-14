import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, h, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { provideSidebarContext } from '@/components/ui/sidebar/utils'
import { useCommandPalette } from '@/features/command-palette/composables/useCommandPalette'
import MobileShellBar from '../MobileShellBar.vue'

const shell = vi.hoisted(() => ({ active: false }))

vi.mock('@/features/app-shell/composables/useAppShell', () => ({ useAppShell: () => ({ active: shell.active }) }))

const Page = { template: '<div />' }

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'dashboard', component: Page, meta: { titleRow: true } },
      { path: '/libraries', name: 'libraries', component: Page, meta: { titleRow: true } },
      { path: '/book/:bookId', name: 'book-detail', component: Page },
    ],
  })
}

/** Stands in for SidebarProvider, which the web layout wraps the bar in. */
function withSidebar(isMobile: boolean) {
  return defineComponent({
    setup() {
      provideSidebarContext({
        state: computed(() => 'expanded' as const),
        open: ref(true),
        setOpen: vi.fn<() => void>(),
        isMobile: ref(isMobile),
        openMobile: ref(false),
        setOpenMobile: vi.fn<() => void>(),
        toggleSidebar: vi.fn<() => void>(),
        widthPx: ref(256),
        setWidth: vi.fn<() => void>(),
        minWidthPx: 200,
        maxWidthPx: 400,
      })
      return () => h(MobileShellBar)
    },
  })
}

let wrapper: VueWrapper | null = null

async function mountAt(path: string, root: Parameters<typeof mount>[0] = MobileShellBar) {
  const router = makeRouter()
  await router.push(path)
  await router.isReady()
  wrapper = mount(root, { global: { plugins: [router] } })
  return router
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  shell.active = false
  useCommandPalette().closePalette()
})

describe('MobileShellBar', () => {
  it('keeps the web bar on phone pages without a title row and away on desktop', async () => {
    await mountAt('/book/3', withSidebar(true))
    expect(wrapper!.find('[data-testid="mobile-shell-bar"]').exists()).toBe(true)
    expect(wrapper!.find('[data-testid="app-top-bar"]').exists()).toBe(false)
    wrapper!.unmount()

    await mountAt('/book/3', withSidebar(false))
    expect(wrapper!.find('[data-testid="mobile-shell-bar"]').exists()).toBe(false)
  })

  it('in the app, shows the page title, back and search instead of the menu', async () => {
    shell.active = true
    document.title = 'Dune · BookOrbit'
    const router = await mountAt('/')
    await router.push('/book/3')
    vi.spyOn(router.options.history, 'state', 'get').mockReturnValue({ back: '/' })
    await router.replace('/book/3?tab=details')
    await flushPromises()

    expect(wrapper!.find('[data-testid="mobile-shell-bar"]').exists()).toBe(false)
    expect(wrapper!.get('[data-testid="app-top-bar-title"]').text()).toBe('Dune')
    const back = vi.spyOn(router, 'back').mockImplementation(() => {})
    await wrapper!.get('[data-testid="app-top-bar-back"]').trigger('click')
    expect(back).toHaveBeenCalledTimes(1)

    await wrapper!.get('[aria-label="Search"]').trigger('click')
    expect(useCommandPalette().isOpen.value).toBe(true)
  })

  it('in the app, follows title changes and leaves pages with their own title row alone', async () => {
    shell.active = true
    document.title = 'Book #3 · BookOrbit'
    const router = await mountAt('/book/3')

    document.title = 'Project Hail Mary · BookOrbit'
    await flushPromises()
    expect(wrapper!.get('[data-testid="app-top-bar-title"]').text()).toBe('Project Hail Mary')
    expect(wrapper!.find('[data-testid="app-top-bar-back"]').exists()).toBe(false)

    await router.push('/libraries')
    await flushPromises()
    expect(wrapper!.find('[data-testid="app-top-bar"]').exists()).toBe(false)
  })

  it('in the app, names only the subject of a `Kind · Name` title', async () => {
    shell.active = true
    document.title = 'Edit Metadata · The Lantern Keeper · BookOrbit'
    await mountAt('/book/3')

    expect(wrapper!.get('[data-testid="app-top-bar-title"]').text()).toBe('The Lantern Keeper')

    document.title = 'Author · Ursula K. Le Guin · BookOrbit'
    await flushPromises()
    expect(wrapper!.get('[data-testid="app-top-bar-title"]').text()).toBe('Ursula K. Le Guin')
  })
})
