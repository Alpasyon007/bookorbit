import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router'
import { SIDEBAR_NAV_REGISTRY } from '@/composables/useSidebarNav'
import { SIDEBAR_SECTIONS } from '@/composables/useSidebarSections'
import { SETTINGS_NAV } from '@/features/settings/lib/settings-nav'
import MorePage from '../views/MorePage.vue'

const mocks = vi.hoisted(() => ({
  permissions: [] as string[],
  superuser: false,
  bookDockTotal: 0,
  logout: vi.fn<() => void>(),
  openLegalNotices: vi.fn<() => void>(),
}))

vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({
    hasPermission: (name: string) => mocks.superuser || mocks.permissions.includes(name),
    hasExplicitPermission: (name: string) => mocks.permissions.includes(name),
    isSuperuser: computed(() => mocks.superuser),
    userPermissions: computed(() => mocks.permissions),
    isDemoRestrictedAccount: computed(() => false),
  }),
}))

vi.mock('@/features/auth/composables/useAuth', () => ({
  useAuth: () => ({ user: ref({ name: 'Ada Reader', username: 'ada', avatarUrl: null, settings: {} }), logout: mocks.logout }),
}))

vi.mock('@/features/book-dock/composables/useBookDockSummary', () => ({
  useBookDockSummary: () => ({ summary: computed(() => ({ total: mocks.bookDockTotal })) }),
}))

vi.mock('@/composables/useBrowseCounts', () => ({ useBrowseCounts: () => ({ counts: ref(null), hasMagazines: ref(false) }) }))

vi.mock('@/features/book-requests/composables/useBookRequestVisibility', () => ({
  useBookRequestVisibility: () => ({ showBookRequests: ref(true) }),
}))

vi.mock('@/features/settings/composables/useAppInfo', () => ({ useAppInfo: () => ({ storyGuides: ref(null) }) }))

vi.mock('@/features/jobs/composables/useJobsSummary', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/jobs/composables/useJobsSummary')>()),
  useJobsSummary: () => ({ summary: ref(null) }),
  useJobsNeedsYou: () => computed(() => 0),
}))

vi.mock('@/features/whats-new/composables/useWhatsNew', () => ({ useWhatsNew: () => ({ hasUnseen: ref(false) }) }))

const appUpdate = vi.hoisted(() => ({ supported: false, available: false }))

vi.mock('@/features/native/update/useAppUpdate', () => ({
  useAppUpdate: () => ({
    supported: appUpdate.supported,
    available: computed(() => appUpdate.available),
    release: ref(appUpdate.available ? { versionName: '3.14.0-custom.2' } : null),
  }),
}))

vi.mock('@/components/legal/useLegalNotices', () => ({ useLegalNotices: () => ({ openLegalNotices: mocks.openLegalNotices }) }))

const Page = { template: '<div />' }

/** Every destination the page can link to, so RouterLink resolves them without the app's real router. */
function linkedRoutes(): RouteRecordRaw[] {
  const names = new Set<string>([
    'dashboard',
    'app-more',
    'app-update',
    'whats-new',
    'tools-entity-manager',
    'tools-duplicate-books',
    'tools-chapter-health',
  ])
  for (const entry of SIDEBAR_NAV_REGISTRY) {
    if (typeof entry.to === 'object' && 'name' in entry.to) names.add(String(entry.to.name))
  }
  for (const section of SIDEBAR_SECTIONS) {
    names.add(section.routeName)
    if (section.indexRouteName) names.add(section.indexRouteName)
  }
  for (const group of SETTINGS_NAV) {
    for (const item of group.items) {
      names.add(item.routeName)
      for (const child of item.children ?? []) names.add(child.routeName)
    }
  }
  return [...names].map((name) => ({ path: `/${name}`, name, component: Page }))
}

let wrapper: VueWrapper | null = null

async function mountPage() {
  const router = createRouter({ history: createMemoryHistory(), routes: linkedRoutes() })
  await router.push('/app-more')
  await router.isReady()
  wrapper = mount(MorePage, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

function entryIds() {
  return wrapper!.findAll('[data-testid^="more-entry-"]').map((element) => element.attributes('data-testid')!.replace('more-entry-', ''))
}

function settingsGroupIds() {
  return wrapper!
    .findAll('[data-testid^="more-settings-group-"]')
    .map((element) => element.attributes('data-testid')!.replace('more-settings-group-', ''))
}

beforeEach(() => {
  mocks.permissions = []
  mocks.superuser = false
  mocks.bookDockTotal = 0
  mocks.logout.mockClear()
  mocks.openLegalNotices.mockClear()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('MorePage', () => {
  it('lists the ungated destinations a user without permissions has, leaving out what the tabs already cover', async () => {
    await mountPage()

    expect(entryIds()).toEqual([
      'authors',
      'series',
      'genres',
      'smartScopes',
      'collections',
      'statistics',
      'reading-history',
      'reading-timeline',
      'achievements',
      'annotations',
    ])
    expect(entryIds()).not.toContain('dashboard')
    expect(entryIds()).not.toContain('offline-downloads')
  })

  it('shows only the settings groups the user can open', async () => {
    await mountPage()

    expect(settingsGroupIds()).toEqual(['you', 'library', 'custom-patches'])
  })

  it('adds gated destinations and server settings once the user holds their permissions', async () => {
    mocks.permissions = ['book_dock_access', 'book_request_access', 'manage_app_settings']
    mocks.bookDockTotal = 4
    await mountPage()

    expect(entryIds()).toEqual(expect.arrayContaining(['book-dock', 'book-requests', 'jobs']))
    expect(entryIds()).not.toContain('tools')
    expect(wrapper!.get('[data-testid="more-entry-book-dock"]').text()).toContain('4')
    expect(settingsGroupIds()).toContain('server')
  })

  it('opens a settings group in place and links to its pages, admin pages included only when allowed', async () => {
    mocks.permissions = ['manage_app_settings']
    await mountPage()

    const server = wrapper!.get('[data-testid="more-settings-group-server"]')
    expect(server.attributes('aria-expanded')).toBe('false')
    await server.trigger('click')

    expect(server.attributes('aria-expanded')).toBe('true')
    expect(wrapper!.get('[data-testid="more-settings-item-admin-ai"]').attributes('href')).toBe('/settings-admin-ai')
    expect(wrapper!.find('[data-testid="more-settings-item-users"]').exists()).toBe(false)
    expect(wrapper!.find('[data-testid="more-settings-item-audit-log"]').exists()).toBe(false)

    await server.trigger('click')
    expect(wrapper!.find('[data-testid="more-settings-item-admin-ai"]').exists()).toBe(false)
  })

  it('gives a superuser every settings group', async () => {
    mocks.superuser = true
    await mountPage()

    expect(settingsGroupIds()).toEqual(SETTINGS_NAV.map((group) => group.id))
  })

  it('signs out and opens About from the bottom of the page', async () => {
    await mountPage()

    await wrapper!.get('[data-testid="more-about"]').trigger('click')
    await wrapper!.get('[data-testid="more-sign-out"]').trigger('click')

    expect(mocks.openLegalNotices).toHaveBeenCalledTimes(1)
    expect(mocks.logout).toHaveBeenCalledTimes(1)
  })

  it('opens the profile from the account card', async () => {
    await mountPage()

    const account = wrapper!.get('[data-testid="more-account"]')
    expect(account.text()).toContain('Ada Reader')
    expect(account.attributes('href')).toBe('/settings-account-profile')
  })

  it('links to the app update only in an app that can update itself, and says when there is one', async () => {
    await mountPage()
    expect(wrapper!.find('[data-testid="more-app-update"]').exists()).toBe(false)
    expect(wrapper!.find('[data-testid="more-update-available"]').exists()).toBe(false)

    wrapper!.unmount()
    Object.assign(appUpdate, { supported: true, available: true })
    await mountPage()
    expect(wrapper!.get('[data-testid="more-app-update"]').attributes('href')).toBe('/app-update')
    expect(wrapper!.get('[data-testid="more-update-available"]').text()).toContain('3.14.0-custom.2')
    Object.assign(appUpdate, { supported: false, available: false })
  })
})
