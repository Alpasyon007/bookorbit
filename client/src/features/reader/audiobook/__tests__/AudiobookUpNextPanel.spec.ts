import { ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AudiobookUpNextPanel from '../AudiobookUpNextPanel.vue'
import { resetUpNextForTests, useUpNext, type UpNextItem } from '../composables/useUpNext'

const apiMock = vi.hoisted(() => vi.fn<(url: string, init?: RequestInit) => Promise<unknown>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))
vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: ref({ id: 1 }) }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

function item(bookId: number, title = `Book ${bookId}`): UpNextItem {
  return { bookId, fileId: bookId * 10, title, authors: ['Ada Vance'], coverVersion: null }
}

function searchResponse(cards: { id: number; title: string }[]) {
  return {
    ok: true,
    json: async () => ({
      items: cards.map((c) => ({
        id: c.id,
        title: c.title,
        authors: ['Sam Reed'],
        files: [{ id: c.id * 10, format: 'mp3', role: 'content', sizeBytes: 1 }],
        hasCover: false,
        coverVersion: 'v',
      })),
      total: cards.length,
      page: 1,
      size: 8,
    }),
  }
}

function mountPanel(currentBookId = 1) {
  return mount(AudiobookUpNextPanel, { props: { currentBookId } })
}

describe('AudiobookUpNextPanel', () => {
  beforeEach(() => {
    localStorage.clear()
    resetUpNextForTests()
    apiMock.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows an empty queue', () => {
    const wrapper = mountPanel()
    expect(wrapper.findAll('[data-testid="up-next-item"]')).toHaveLength(0)
    expect(wrapper.text()).toContain('bookorbitpp.audiobook.upNext.empty')
  })

  it('lists, reorders and removes queued books', async () => {
    const upNext = useUpNext()
    upNext.add(item(2, 'Second'))
    upNext.add(item(3, 'Third'))
    const wrapper = mountPanel()

    const rows = () => wrapper.findAll('[data-testid="up-next-item"]').map((row) => row.text())
    expect(rows()[0]).toContain('Second')

    await wrapper.findAll('[data-testid="up-next-item"]')[1]!.find('[aria-label="bookorbitpp.audiobook.upNext.moveUp"]').trigger('click')
    expect(rows()[0]).toContain('Third')

    await wrapper.findAll('[data-testid="up-next-item"]')[0]!.find('[aria-label="bookorbitpp.audiobook.upNext.remove"]').trigger('click')
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toContain('Second')
  })

  it('asks the player to play a queued book now', async () => {
    useUpNext().add(item(4, 'Fourth'))
    const wrapper = mountPanel()

    await wrapper.find('[aria-label="bookorbitpp.audiobook.upNext.playNow"]').trigger('click')

    expect(wrapper.emitted('play')).toEqual([[item(4, 'Fourth')]])
  })

  it('adds search results and marks the current and queued books', async () => {
    vi.useFakeTimers()
    useUpNext().add(item(9, 'Queued'))
    apiMock.mockResolvedValue(
      searchResponse([
        { id: 1, title: 'Current' },
        { id: 9, title: 'Queued' },
        { id: 12, title: 'Fresh' },
      ]),
    )
    const wrapper = mountPanel(1)

    await wrapper.find('[data-testid="up-next-search"]').setValue('fre')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()

    const results = wrapper.findAll('[data-testid="up-next-result"]')
    expect(results).toHaveLength(3)
    expect(results[0]!.find('button').attributes('disabled')).toBeDefined()
    expect(results[1]!.find('button').attributes('disabled')).toBeDefined()

    await results[2]!.find('button').trigger('click')
    expect(useUpNext().items.value.map((entry) => entry.bookId)).toEqual([9, 12])
  })
})
