import { flushPromises, mount, RouterLinkStub, shallowMount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { Permission } from '@bookorbit/types'
import type { BookRequestItem } from '@bookorbit/types'

/**
 * BookOrbit++: the drawer's footer and the search-again form it opens. Everything the body shows is
 * stubbed out: the cases here are about one button and the call behind it.
 */
const api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()
vi.mock('@/lib/api', () => ({ api: (...args: [string, RequestInit?]) => api(...args) }))
const hasPermission = vi.fn<(permission: string) => boolean>()
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: (permission: string) => hasPermission(permission) }),
}))
// The real composable builds the router at module scope.
vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: { value: { id: 1 } } }) }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: '7' }, query: {} }),
  useRouter: () => ({ push: vi.fn<() => void>() }),
}))
// The real one opens a socket.
vi.mock('../composables/useBookRequestProgress', async () => {
  const { ref } = await import('vue')
  return {
    useBookRequestProgress: () => ({
      progressByRequest: ref({}),
      onRequestsChanged: vi.fn<() => void>(),
      pruneSettledProgress: vi.fn<() => void>(),
    }),
  }
})
const toast = vi.hoisted(() => ({ success: vi.fn<(message: string) => void>(), error: vi.fn<(message: string, options?: unknown) => void>() }))
vi.mock('vue-sonner', () => ({ toast }))

import RequestDetailPanel from '../components/RequestDetailPanel.vue'
import { resetResearchOptions } from '../composables/useRequestResearch'

const ME = 1
const SOMEBODY_ELSE = 9
const SEARCH_URL = '/api/v1/book-request-research/7/search'

function request(overrides: Partial<BookRequestItem> = {}): BookRequestItem {
  return {
    id: 7,
    userId: SOMEBODY_ELSE,
    mediaKind: 'ebook',
    status: 'approved',
    title: 'Spark of the Everflame',
    authors: ['Penn Cole'],
    preferredFormats: ['epub'],
    targetLibraryId: 1,
    targetLibraryName: 'Books',
    targetFolderId: null,
    fulfillerUserId: null,
    companionRequestId: null,
    targetBookId: null,
    matchedBookId: null,
    language: null,
    coverUrl: null,
    subscribers: [],
    download: null,
    dismissed: false,
    ...overrides,
  } as BookRequestItem
}

function respond(body: unknown) {
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) } as Response)
}

function refuse(status: number, body: unknown) {
  return Promise.resolve({ ok: false, status, json: () => Promise.resolve(body) } as Response)
}

interface Scene {
  request: BookRequestItem
  /** What the search-again call answers with. */
  search: () => Promise<Response>
}

async function render(overrides: Partial<Scene> = {}) {
  const scene: Scene = { request: request(), search: () => respond(request({ status: 'searching' })), ...overrides }
  api.mockImplementation((input: string) => {
    if (input === SEARCH_URL) return scene.search()
    if (input.endsWith('/book-request-research/options')) {
      return respond({ autoGrabMinScore: 80, lowestMinScore: 50, profileActive: { ebook: true, audiobook: false } })
    }
    if (input.endsWith('/book-requests/7')) return respond(scene.request)
    if (input.endsWith('/libraries')) return respond([])
    return respond({})
  })
  const wrapper = mount(RequestDetailPanel, {
    global: {
      stubs: {
        RouterLink: RouterLinkStub,
        DialogPortal: { template: '<div><slot /></div>' },
        DropdownMenu: true,
        RequestDrawerToolbar: true,
        RequestDrawerSection: true,
        RequestPairSwitch: true,
        RequestCover: true,
        RequestStatusCard: true,
        RequestAttemptsPanel: true,
        RequestSeedPanel: true,
        RequestUploadSection: true,
        RequestReviewPanel: true,
        ReleaseUnitChooser: true,
        RequestFulfilDialog: true,
      },
    },
  })
  await flushPromises()
  return wrapper
}

function footerButton(wrapper: VueWrapper, label: string) {
  return wrapper
    .get('footer')
    .findAll('button')
    .find((button) => button.text() === label)
}

function dialog(wrapper: VueWrapper) {
  return wrapper.find('[role="dialog"]')
}

async function pressInDialog(wrapper: VueWrapper, label: string) {
  await dialog(wrapper)
    .findAll('button')
    .find((button) => button.text() === label)!
    .trigger('click')
  await flushPromises()
}

function searchCalls() {
  return api.mock.calls
    .filter(([input]) => input === SEARCH_URL)
    .map(([, init]) => ({ method: init?.method, body: JSON.parse(String(init?.body)) as unknown }))
}

beforeEach(() => {
  api.mockReset()
  toast.success.mockReset()
  toast.error.mockReset()
  resetResearchOptions()
  // A moderator, unless a case says otherwise.
  hasPermission.mockImplementation((permission) => permission === Permission.ManageBookRequests)
})

describe('RequestDetailPanel search again', () => {
  it('offers it beside picking a release on an approved request the viewer may fulfil', async () => {
    const wrapper = await render()

    const buttons = wrapper
      .get('footer')
      .findAll('button')
      .map((button) => button.text())
    expect(buttons.slice(0, 2)).toEqual(['Pick release', 'Search again'])
    // Picking by hand stays the primary action; searching again is the quiet one beside it.
    expect(footerButton(wrapper, 'Pick release')!.attributes('data-variant')).toBeUndefined()
    expect(footerButton(wrapper, 'Search again')!.attributes('data-variant')).toBe('outline')
    expect(dialog(wrapper).exists()).toBe(false)
  })

  it('offers it on a failed request too, beside trying another release', async () => {
    const wrapper = await render({ request: request({ status: 'failed' }) })

    expect(footerButton(wrapper, 'Try another release')).toBeDefined()
    expect(footerButton(wrapper, 'Search again')).toBeDefined()
  })

  it('does not offer it while a search is already running', async () => {
    const wrapper = await render({ request: request({ status: 'searching' }) })

    expect(footerButton(wrapper, 'Pick release')).toBeDefined()
    expect(footerButton(wrapper, 'Search again')).toBeUndefined()
  })

  it.each(['pending', 'downloading', 'available'] as const)('does not offer it on a %s request', async (status) => {
    const wrapper = await render({ request: request({ status }) })

    expect(footerButton(wrapper, 'Search again')).toBeUndefined()
  })

  it('does not offer it to somebody who may not fulfil the request', async () => {
    hasPermission.mockImplementation((permission) => permission === Permission.BookRequestSelfFulfill)
    const wrapper = await render()

    expect(wrapper.find('footer').text()).not.toContain('Search again')
  })

  it('offers it to a self-fulfiller on the request that is theirs to drive', async () => {
    hasPermission.mockImplementation((permission) => permission === Permission.BookRequestSelfFulfill)
    const wrapper = await render({ request: request({ userId: ME }) })

    expect(footerButton(wrapper, 'Search again')).toBeDefined()
  })

  it('asks first, then posts the chosen floor and profile choice and shows the request searching', async () => {
    const wrapper = await render()

    await footerButton(wrapper, 'Search again')!.trigger('click')
    await flushPromises()
    expect(searchCalls()).toEqual([])
    expect(dialog(wrapper).text()).toContain('Search again for this request?')

    await dialog(wrapper).get('select').setValue('60')
    await dialog(wrapper).get('input[type="checkbox"]').setValue(true)
    await pressInDialog(wrapper, 'Search again')

    expect(searchCalls()).toEqual([{ method: 'POST', body: { minScore: 60, ignoreProfile: true } }])
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Searching again')
    expect(dialog(wrapper).exists()).toBe(false)
    // The row that came back is already searching, so the button goes with it.
    expect(footerButton(wrapper, 'Search again')).toBeUndefined()
  })

  it('posts an empty body when the usual floor is left as it is', async () => {
    const wrapper = await render()

    await footerButton(wrapper, 'Search again')!.trigger('click')
    await flushPromises()
    await pressInDialog(wrapper, 'Search again')

    expect(searchCalls()).toEqual([{ method: 'POST', body: {} }])
  })

  it('searches nothing when the person goes back', async () => {
    const wrapper = await render()

    await footerButton(wrapper, 'Search again')!.trigger('click')
    await flushPromises()
    await pressInDialog(wrapper, 'Go back')

    expect(searchCalls()).toEqual([])
    expect(dialog(wrapper).exists()).toBe(false)
    expect(footerButton(wrapper, 'Search again')).toBeDefined()
  })

  it("says why in the server's words when the search is refused, and leaves the request as it was", async () => {
    const wrapper = await render({ search: () => refuse(409, { message: 'A search is already running for this request', errorCode: null }) })

    await footerButton(wrapper, 'Search again')!.trigger('click')
    await flushPromises()
    await pressInDialog(wrapper, 'Search again')

    expect(toast.error).toHaveBeenCalledExactlyOnceWith('Could not search again for that request', {
      description: 'A search is already running for this request',
    })
    expect(toast.success).not.toHaveBeenCalled()
    expect(dialog(wrapper).exists()).toBe(false)
    expect(footerButton(wrapper, 'Search again')).toBeDefined()
  })
})

it('stores an edited narrator before the approval, which may start the automatic search', async () => {
  const request = {
    id: 7,
    userId: 2,
    title: 'Dune',
    authors: [],
    mediaKind: 'audiobook',
    status: 'pending',
    narrator: 'Scott Brick',
    targetLibraryId: 3,
    targetLibraryName: 'Books',
    targetFolderId: 5,
    targetBookId: null,
    subscribers: [],
    preferredFormats: [],
  }
  let narratorSaves = true
  vi.mocked(api).mockReset()
  vi.mocked(api).mockImplementation(async (url) => {
    if (url === '/api/v1/libraries') return Response.json([{ id: 3, name: 'Books', folders: [{ id: 5 }] }])
    if (url === '/api/v1/book-requests/7') return Response.json(request)
    if (url === '/api/v1/book-requests/7/narrator') {
      return narratorSaves ? Response.json({ ...request, narrator: 'Simon Vance' }) : Response.json({ message: 'No' }, { status: 400 })
    }
    if (url === '/api/v1/admin/book-requests/7/approve') return Response.json({ ...request, narrator: 'Simon Vance', status: 'approved' })
    return Response.json({})
  })
  const wrapper = shallowMount(RequestDetailPanel, {
    global: { renderStubDefaultSlot: true, stubs: { RouterLink: true, Button: false, Primitive: false } },
  })
  onTestFinished(() => wrapper.unmount())
  await flushPromises()
  const posted = () =>
    vi
      .mocked(api)
      .mock.calls.filter(([, init]) => init?.method === 'POST')
      .map(([url]) => url)

  const field = wrapper.get<HTMLInputElement>('#request-narrator')
  expect(field.element.value).toBe('Scott Brick')
  await field.setValue('  Simon   Vance ')
  expect(posted()).toEqual([])

  // Approving anyway would let the search start for a recording nobody asked for.
  narratorSaves = false
  await wrapper.get('button[aria-keyshortcuts="a"]').trigger('click')
  await flushPromises()
  expect(posted()).toEqual(['/api/v1/book-requests/7/narrator'])

  narratorSaves = true
  await wrapper.get('button[aria-keyshortcuts="a"]').trigger('click')
  await flushPromises()
  expect(posted().slice(1)).toEqual(['/api/v1/book-requests/7/narrator', '/api/v1/admin/book-requests/7/approve'])
  const change = vi.mocked(api).mock.calls.find(([url]) => url === '/api/v1/book-requests/7/narrator')
  expect(JSON.parse(String(change?.[1]?.body))).toEqual({ narrator: 'Simon Vance' })
})
