import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { reactive, ref } from 'vue'
import type { NotebookOverview } from '@bookorbit/types'
import { ApiError } from '@/lib/api-json'
import { installNotebookMessages } from '../../__tests__/notebook-i18n'

const mocks = vi.hoisted(() => ({ replace: vi.fn<(to: unknown) => Promise<void>>(), reload: vi.fn<() => Promise<void>>() }))
const route = reactive<{ query: Record<string, string> }>({ query: {} })
const overview = ref<NotebookOverview | null>(null)
const overviewError = ref<unknown>(null)

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRoute: () => route, useRouter: () => ({ replace: mocks.replace }) }
})
vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: ref({ id: 1, settings: { timezone: 'UTC' } }) }) }))
vi.mock('../../composables/useNotebookOverview', () => ({
  useNotebookOverview: () => ({ overview, error: overviewError, loading: ref(false), reload: mocks.reload }),
}))

import NotebookView from '../NotebookView.vue'

const sections = {
  PageTitleRow: { props: ['title'], template: '<h1>{{ title }}</h1>' },
  NotebookEntriesSection: { template: '<div data-testid="section-entries" />' },
  NotebookBooksSection: { template: '<div data-testid="section-books" />' },
  NotebookReviewSection: { props: ['today'], template: '<div data-testid="section-review">{{ today }}</div>' },
  NotebookOnThisDaySection: { props: ['today', 'timeZone'], template: '<div data-testid="section-on-this-day">{{ timeZone }}</div>' },
  NotebookTrashSection: { template: '<div data-testid="section-trash" />' },
  NotebookSideRail: { template: '<aside data-testid="rail" />' },
}

function counts(): NotebookOverview {
  return {
    total: 3,
    highlights: 2,
    journal: 1,
    bookmarks: 0,
    reviews: 0,
    starred: 0,
    withNotes: 1,
    approximate: 0,
    books: 1,
    colors: [],
    origins: [],
  }
}

describe('NotebookView', () => {
  beforeAll(installNotebookMessages)

  beforeEach(() => {
    vi.clearAllMocks()
    route.query = {}
    overview.value = counts()
    overviewError.value = null
  })

  it('opens on the entry stream with the side rail', () => {
    const wrapper = mount(NotebookView, { global: { stubs: sections } })

    expect(wrapper.text()).toContain('Notebook')
    expect(wrapper.find('[data-testid="section-entries"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="rail"]').exists()).toBe(true)
    expect(wrapper.findAll('nav button').map((button) => button.text())).toEqual(['Everything', 'Books', 'Review', 'On this day', 'Trash'])
  })

  it('switches sections through the query string', async () => {
    const wrapper = mount(NotebookView, { global: { stubs: sections } })

    await wrapper.get('[data-view="trash"]').trigger('click')
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'notebook', query: { view: 'trash' } })

    route.query = { view: 'on-this-day' }
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="section-on-this-day"]').text()).toBe('UTC')

    await wrapper.get('[data-view="entries"]').trigger('click')
    expect(mocks.replace).toHaveBeenLastCalledWith({ name: 'notebook', query: {} })
  })

  it('explains when the server keeps the notebook to the phone apps', () => {
    overview.value = null
    overviewError.value = new ApiError('attest', 403, 'APP_ATTEST_REQUIRED', null)

    const wrapper = mount(NotebookView, { global: { stubs: sections } })

    expect(wrapper.text()).toContain('The notebook is not available')
    expect(wrapper.find('nav').exists()).toBe(false)
  })
})
