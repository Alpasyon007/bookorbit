import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import type { BookCard } from '@bookorbit/types'
import { DIRECT_SERIES_BOOKS_KEY } from '../composables/useBookWindow'
import { COVER_ASPECT_RATIO_KEY } from '../lib/cover-aspect-ratio'
import type { SeriesGridRow } from '../lib/series-grid-layout'
import VirtualBookGrid from './VirtualBookGrid.vue'

const scrollToItemMock = vi.fn<(index: number, options?: { align?: string }) => void>()
const scrollToPositionMock = vi.fn<(offset: number) => void>()
const scrollerStart = ref(0)

vi.mock('vue-virtual-scroller', () => ({
  RecycleScroller: {
    name: 'RecycleScroller',
    props: ['items'],
    emits: ['update'],
    methods: {
      scrollToItem(index: number, options?: { align?: string }) {
        scrollToItemMock(index, options)
      },
      getScroll() {
        return { start: scrollerStart.value }
      },
      findItemIndex(this: { items: SeriesGridRow[] }, offset: number) {
        let remaining = offset
        return this.items.findIndex((row) => {
          remaining -= row.size
          return remaining < 0
        })
      },
      getItemOffset(this: { items: SeriesGridRow[] }, index: number) {
        return this.items.slice(0, index).reduce((offset, row) => offset + row.size, 0)
      },
      scrollToPosition(offset: number) {
        scrollToPositionMock(offset)
      },
    },
    template: '<div data-testid="recycle-scroller"><slot v-for="item in items" :key="item.id" :item="item" /></div>',
  },
}))

vi.mock('./BookCoverCard.vue', () => ({
  default: {
    name: 'BookCoverCard',
    props: ['book', 'selectionMode', 'selected', 'showLabel', 'coverAspectRatio', 'mediaKind'],
    emits: ['action', 'select', 'update:book'],
    template:
      '<div>' +
      '<button data-testid="book-card" :data-cover-ratio="coverAspectRatio || \'\'" :data-media-kind="mediaKind || \'\'" @click="$emit(\'action\', \'quick-view\')">' +
      '{{ book.id }}<span v-if="showLabel" data-testid="book-card-label-slot" /></button>' +
      '<button data-testid="book-card-select" @click="$emit(\'select\', $event)">select</button>' +
      '<button data-testid="book-card-update" @click="$emit(\'update:book\', { ...book, title: \'Updated\' })">update</button>' +
      '</div>',
  },
}))

vi.mock('./CollapsedSeriesCard.vue', () => ({
  default: {
    name: 'CollapsedSeriesCard',
    props: ['book', 'showLabel', 'selectionMode', 'coverAspectRatio', 'mediaKind'],
    template:
      '<div data-testid="collapsed-series-card" :data-selection-mode="String(selectionMode)" :data-cover-ratio="coverAspectRatio || \'\'" :data-media-kind="mediaKind || \'\'">{{ book.id }}<span v-if="showLabel" data-testid="series-card-label-slot" /></div>',
  },
}))

const displaySettingsState = {
  gridCardPrimaryLabel: ref('hidden'),
  gridCardSecondaryLabel: ref('hidden'),
  cardInfoMode: ref('hover-overlay'),
}

vi.mock('@/composables/useDisplaySettings', () => ({
  useDisplaySettings: () => displaySettingsState,
}))

function makeBook(id: number, overrides: Partial<BookCard> = {}): BookCard {
  return {
    id,
    status: 'present',
    coverAspectRatio: '2/3',
    title: `Book ${id}`,
    authors: [],
    seriesName: null,
    seriesIndex: String(id),
    files: [],
    publishedDate: null,
    publishedYear: null,
    language: null,
    genres: [],
    tags: [],
    rating: null,
    readingProgress: null,
    readStatus: null,
    addedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: null,
    coverVersion: 'legacy:2026-01-01T00:00:00.000Z',
    metadataScore: null,
    hasCover: false,
    hasMetadataLocks: false,
    lockedFields: [],
    subtitle: null,
    publisher: null,
    pageCount: null,
    isbn13: null,
    narrators: [],
    customMetadata: [],
    ...overrides,
  }
}

describe('VirtualBookGrid', () => {
  it('renders grouped headings and forwards the same card actions as the ordinary grid', async () => {
    const alpha = { key: 'series:1', label: 'Crown of Ash' }
    const none = { key: 'none', label: null }
    const wrapper = mount(VirtualBookGrid, {
      props: {
        books: [makeBook(1), makeBook(2)],
        coverSize: 120,
        gridGap: 12,
        seriesGridBlocks: [[[alpha], [none]]],
      },
    })

    expect(wrapper.findAll('h2').map((heading) => heading.text())).toEqual(['Crown of Ash', 'Standalone'])
    await wrapper.get('[data-testid="book-card"]').trigger('click')
    expect(wrapper.emitted('action')?.[0]).toEqual([makeBook(1), 'quick-view'])
    await wrapper.get('[data-testid="book-card-select"]').trigger('click')
    expect(wrapper.emitted('select')?.[0]?.[0]).toBe(1)
  })

  it('renders nested headings with full accessible depth and a single card', () => {
    const path = Array.from({ length: 6 }, (_, index) => ({ key: `series:${index + 1}`, label: `Series ${index + 1}` }))
    const wrapper = mount(VirtualBookGrid, {
      props: { books: [makeBook(1)], coverSize: 120, gridGap: 12, seriesGridBlocks: [[path]] },
    })

    expect(wrapper.findAll('h2, h3, h4, h5, h6, [role="heading"]').map((heading) => heading.text())).toEqual(path.map((series) => series.label))
    expect(wrapper.get('[role="heading"]').attributes('aria-level')).toBe('7')
    expect(wrapper.findAll('[data-testid="book-card"]')).toHaveLength(1)
  })

  it('renders direct parent books under a subordinate Standalone heading after the child page', () => {
    const parent = { key: 'series:1', label: 'Parent' }
    const child = { key: 'series:2', label: 'Child' }
    const direct = { key: DIRECT_SERIES_BOOKS_KEY, label: null }
    const standalone = { key: 'none', label: null }
    const children = Array.from({ length: 100 }, () => [parent, child])
    const wrapper = mount(VirtualBookGrid, {
      props: {
        books: Array.from({ length: 102 }, (_, index) => makeBook(index + 1)),
        coverSize: 120,
        gridGap: 12,
        seriesGridBlocks: [children, [[parent, direct], [standalone]]],
      },
    })

    expect(wrapper.findAll('h2, h3').map((heading) => [heading.element.tagName, heading.text()])).toEqual([
      ['H2', 'Parent'],
      ['H3', 'Child'],
      ['H3', 'Standalone'],
      ['H2', 'Standalone'],
    ])
    expect(wrapper.findAll('[data-testid="book-card"]')).toHaveLength(102)
  })

  it('applies heading preferences to global and nested Standalone while keeping accessible depth', () => {
    const parent = { key: 'series:1', label: 'Parent' }
    const direct = { key: DIRECT_SERIES_BOOKS_KEY, label: null }
    const standalone = { key: 'none', label: null }
    const wrapper = mount(VirtualBookGrid, {
      props: {
        books: [makeBook(1), makeBook(2)],
        coverSize: 120,
        gridGap: 12,
        seriesGridBlocks: [[[parent, direct], [standalone]]],
        seriesGridStandaloneLabel: 'Single titles',
        seriesGridHeadingIndent: 12,
        seriesGridShowDividers: false,
      },
    })
    expect(wrapper.findAll('h2, h3').map((heading) => [heading.element.tagName, heading.text()])).toEqual([
      ['H2', 'Parent'],
      ['H3', 'Single titles'],
      ['H2', 'Single titles'],
    ])
    expect(wrapper.get('h3').classes()).toContain('border-transparent')
    expect(wrapper.get('h3').element.parentElement?.style.paddingInlineStart).toBe('12px')
  })

  it('asks for the immediately preceding server page at a distant grouped range', () => {
    const books = Array.from({ length: 202 }, (_, index) => makeBook(index + 1))
    const wrapper = mount(VirtualBookGrid, { props: { books, coverSize: 120, gridGap: 12, seriesGridBlocks: [] } })
    const scroller = wrapper.getComponent({ name: 'RecycleScroller' })
    const rows = scroller.props('items') as { start: number; end: number }[]
    const rowIndex = rows.findIndex((row) => row.start === 200)
    scroller.vm.$emit('update', rowIndex, rowIndex + 1, rowIndex, rowIndex)

    expect(wrapper.emitted('range')?.[0]).toEqual([199, rows[rowIndex]!.end - 1])
  })

  it('anchors the same book when a late preceding page joins its row and removes the provisional heading', async () => {
    const previous = [{ key: 'series:1', label: 'Earlier series' }]
    const poppyWar = [{ key: 'series:2', label: 'The Poppy War' }]
    const firstPage = [...Array.from({ length: 98 }, () => previous), poppyWar, poppyWar]
    const secondPage = [poppyWar]
    const wrapper = mount(VirtualBookGrid, {
      props: {
        books: Array.from({ length: 101 }, (_, index) => makeBook(index + 1)),
        coverSize: 250,
        gridGap: 20,
        seriesGridBlocks: [undefined, secondPage],
      },
    })
    const scroller = wrapper.getComponent({ name: 'RecycleScroller' })
    const initialRows = scroller.props('items') as SeriesGridRow[]
    const initialRowIndex = initialRows.findIndex((row) => row.id === 'row:100')
    const offsetInRow = 17
    scrollerStart.value = initialRows.slice(0, initialRowIndex).reduce((offset, row) => offset + row.size, offsetInRow)
    scrollToPositionMock.mockClear()

    try {
      await wrapper.setProps({ seriesGridBlocks: [firstPage, secondPage] })
      await nextTick()

      const rows = scroller.props('items') as SeriesGridRow[]
      const mergedRowIndex = rows.findIndex((row) => row.id === 'row:98')
      expect(rows[mergedRowIndex]).toMatchObject({ start: 98, end: 101 })
      expect(initialRows[initialRowIndex]).toMatchObject({ start: 100, end: 101 })
      expect(wrapper.findAll('h2').map((heading) => heading.text())).toEqual(['Earlier series', 'The Poppy War'])
      expect(scrollToPositionMock).toHaveBeenCalledWith(rows.slice(0, mergedRowIndex).reduce((offset, row) => offset + row.size, offsetInRow))

      scroller.vm.$emit('update', mergedRowIndex, mergedRowIndex + 1, mergedRowIndex, mergedRowIndex + 1)
      expect(wrapper.emitted('range')?.at(-1)).toEqual([0, 100])
    } finally {
      scrollerStart.value = 0
      wrapper.unmount()
    }
  })

  it.each([
    { virtualized: true, squareCoverScale: 1 },
    { virtualized: false, squareCoverScale: 1 },
    { virtualized: false, squareCoverScale: 1.2 },
  ])('passes the media preference to collapsed cards with %o', (layout) => {
    const book = makeBook(1, {
      collapsedSeries: { bookCount: 3, readCount: 0, coverBookIds: [1, 2, 3], seriesLatestAddedAt: null },
    })
    const wrapper = mount(VirtualBookGrid, {
      props: { books: [book], coverSize: 120, gridGap: 12, mediaKind: 'audiobook', ...layout },
    })

    expect(wrapper.get('[data-testid="collapsed-series-card"]').attributes('data-media-kind')).toBe('audiobook')
  })

  it('uses the virtual scroller by default', () => {
    const wrapper = mount(VirtualBookGrid, {
      props: {
        books: [makeBook(1), makeBook(2)],
        coverSize: 120,
        gridGap: 12,
      },
    })

    expect(wrapper.find('[data-testid="recycle-scroller"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="book-grid-static"]').exists()).toBe(false)
  })

  it('renders every book directly when virtualization is disabled', () => {
    const books = Array.from({ length: 27 }, (_, index) => makeBook(index + 1))
    const wrapper = mount(VirtualBookGrid, {
      props: {
        books,
        coverSize: 120,
        gridGap: 12,
        virtualized: false,
      },
    })

    expect(wrapper.find('[data-testid="recycle-scroller"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="book-card"]')).toHaveLength(27)
    expect(wrapper.get('[data-testid="book-grid-static"]').classes()).toContain('items-end')
  })

  it('keeps book actions wired in direct render mode', async () => {
    const books = [makeBook(1)]
    const wrapper = mount(VirtualBookGrid, {
      props: {
        books,
        coverSize: 120,
        gridGap: 12,
        virtualized: false,
      },
    })

    await wrapper.get('[data-testid="book-card"]').trigger('click')

    expect(wrapper.emitted('action')).toEqual([[books[0], 'quick-view']])
  })

  it('forwards select and update events in direct render mode', async () => {
    const books = [makeBook(1)]
    const wrapper = mount(VirtualBookGrid, {
      props: {
        books,
        coverSize: 120,
        gridGap: 12,
        virtualized: false,
      },
    })

    await wrapper.get('[data-testid="book-card-select"]').trigger('click')
    await wrapper.get('[data-testid="book-card-update"]').trigger('click')

    expect(wrapper.emitted('select')?.[0]?.[0]).toBe(1)
    const updateEvent = wrapper.emitted('update:book')
    expect(updateEvent).toBeDefined()
    const updatedBook = updateEvent?.[0]?.[0] as BookCard | undefined
    expect(updatedBook).toBeDefined()
    expect(updatedBook?.title).toBe('Updated')
  })

  it('forwards select and update events in virtualized mode', async () => {
    const books = [makeBook(2)]
    const wrapper = mount(VirtualBookGrid, {
      props: {
        books,
        coverSize: 120,
        gridGap: 12,
      },
    })

    await wrapper.get('[data-testid="book-card-select"]').trigger('click')
    await wrapper.get('[data-testid="book-card-update"]').trigger('click')

    expect(wrapper.emitted('select')?.[0]?.[0]).toBe(2)
    const updateEvent = wrapper.emitted('update:book')
    expect(updateEvent).toBeDefined()
    const updatedBook = updateEvent?.[0]?.[0] as BookCard | undefined
    expect(updatedBook).toBeDefined()
    expect(updatedBook?.title).toBe('Updated')
  })

  it("gives every virtualized tile the grid's shape, whatever the book's own", () => {
    const series = makeBook(3, {
      coverAspectRatio: '2/3',
      collapsedSeries: { bookCount: 2, readCount: 0, coverBookIds: [3], seriesLatestAddedAt: null },
    })
    const wrapper = mount(VirtualBookGrid, {
      props: {
        books: [makeBook(1, { coverAspectRatio: '2/3' }), makeBook(2, { coverAspectRatio: '1/1' }), series],
        coverSize: 120,
        gridGap: 12,
      },
      global: { provide: { [COVER_ASPECT_RATIO_KEY as symbol]: ref('1/1') } },
    })

    expect(wrapper.findAll('[data-testid="book-card"]').map((card) => card.attributes('data-cover-ratio'))).toEqual(['1/1', '1/1'])
    expect(wrapper.get('[data-testid="collapsed-series-card"]').attributes('data-cover-ratio')).toBe('1/1')
  })

  it.each([false, true])('forwards selection mode to collapsed series cards when virtualized=%s', (virtualized) => {
    const seriesBook = makeBook(4, {
      collapsedSeries: {
        bookCount: 3,
        readCount: 0,
        coverBookIds: [4],
        seriesLatestAddedAt: null,
      },
    })
    const wrapper = mount(VirtualBookGrid, {
      props: {
        books: [seriesBook],
        coverSize: 120,
        gridGap: 12,
        selectionMode: true,
        virtualized,
      },
    })

    expect(wrapper.get('[data-testid="collapsed-series-card"]').attributes('data-selection-mode')).toBe('true')
  })

  it('scales square cover slots independently of media format in static mode', () => {
    const books = [
      makeBook(1, {
        coverAspectRatio: '2/3',
        files: [
          { id: 11, format: 'epub', role: 'primary', sizeBytes: null },
          { id: 12, format: 'm4b', role: 'content', sizeBytes: null },
        ],
      }),
      makeBook(2, { coverAspectRatio: '1/1', files: [{ id: 22, format: 'epub', role: 'primary', sizeBytes: null }] }),
    ]

    const wrapper = mount(VirtualBookGrid, {
      props: {
        books,
        coverSize: 120,
        gridGap: 12,
        virtualized: false,
        squareCoverScale: 1.25,
      },
    })

    const itemWrappers = wrapper.findAll('.min-w-0.shrink-0')
    expect(itemWrappers).toHaveLength(2)
    expect(wrapper.get('[data-testid="book-grid-static"]').classes()).toContain('content-start')
    expect(wrapper.get('[data-testid="book-grid-static"]').classes()).toContain('items-end')
    const cards = wrapper.findAll('[data-testid="book-card"]')
    expect(cards[0]!.attributes('data-cover-ratio')).toBe('2/3')
    expect(cards[1]!.attributes('data-cover-ratio')).toBe('1/1')

    const ebookWrapperStyle = itemWrappers[0]!.attributes('style')
    const audioWrapperStyle = itemWrappers[1]!.attributes('style')

    expect(ebookWrapperStyle).toContain('width: 120px;')
    expect(audioWrapperStyle).toContain('width: 150px;')
  })

  it("frames and sizes each book as the grid's medium when it has that medium", () => {
    const books = [
      makeBook(1, {
        coverAspectRatio: '2/3',
        files: [
          { id: 11, format: 'epub', role: 'primary', sizeBytes: null },
          { id: 12, format: 'm4b', role: 'content', sizeBytes: null },
        ],
      }),
      makeBook(2, { coverAspectRatio: '2/3', files: [{ id: 22, format: 'epub', role: 'primary', sizeBytes: null }] }),
    ]

    const wrapper = mount(VirtualBookGrid, {
      props: { books, coverSize: 120, gridGap: 12, virtualized: false, squareCoverScale: 1.25, mediaKind: 'audiobook' },
    })

    const cards = wrapper.findAll('[data-testid="book-card"]')
    expect(cards.map((card) => card.attributes('data-cover-ratio'))).toEqual(['1/1', '2/3'])
    expect(cards.map((card) => card.attributes('data-media-kind'))).toEqual(['audiobook', 'audiobook'])
    const itemWrappers = wrapper.findAll('.min-w-0.shrink-0')
    expect(itemWrappers[0]!.attributes('style')).toContain('width: 150px;')
    expect(itemWrappers[1]!.attributes('style')).toContain('width: 120px;')
  })

  it.each([true, false])('forwards the media kind to every card when virtualized=%s', (virtualized) => {
    const wrapper = mount(VirtualBookGrid, {
      props: { books: [makeBook(1), makeBook(2)], coverSize: 120, gridGap: 12, virtualized, mediaKind: 'comic' },
    })

    expect(wrapper.findAll('[data-testid="book-card"]').map((card) => card.attributes('data-media-kind'))).toEqual(['comic', 'comic'])
  })

  describe('while the grid scrolls', () => {
    afterEach(() => {
      vi.useRealTimers()
      document.body.innerHTML = ''
    })

    it.each([false, true])('suppresses hover while scrolling with series grid=%s', async (grouped) => {
      vi.useFakeTimers()
      const scrollBox = document.createElement('div')
      scrollBox.style.overflowY = 'auto'
      document.body.appendChild(scrollBox)
      const wrapper = mount(VirtualBookGrid, {
        props: {
          books: [makeBook(1)],
          coverSize: 120,
          gridGap: 12,
          seriesGridBlocks: grouped ? [[[{ key: 'series:1', label: 'Series' }]]] : undefined,
        },
        attachTo: scrollBox,
      })
      await nextTick()
      const scroller = () => wrapper.get('[data-testid="recycle-scroller"]')

      scrollBox.dispatchEvent(new Event('scroll'))
      await nextTick()
      expect(scroller().classes()).toContain('book-grid-scroller--scrolling')

      vi.advanceTimersByTime(100)
      scrollBox.dispatchEvent(new Event('scroll'))
      vi.advanceTimersByTime(100)
      await nextTick()
      expect(scroller().classes()).toContain('book-grid-scroller--scrolling')

      vi.advanceTimersByTime(60)
      await nextTick()
      expect(scroller().classes()).not.toContain('book-grid-scroller--scrolling')
      wrapper.unmount()
    })
  })

  describe('windowed slots', () => {
    it('renders skeletons for placeholder slots and cards for loaded slots', () => {
      const wrapper = mount(VirtualBookGrid, {
        props: {
          books: [makeBook(1), { id: -1, placeholder: true as const }, makeBook(2)],
          coverSize: 120,
          gridGap: 12,
        },
      })

      expect(wrapper.findAll('[data-testid="book-cover-skeleton"]')).toHaveLength(1)
      expect(wrapper.findAll('[data-testid="book-card"]')).toHaveLength(2)
    })

    it("draws a placeholder slot in the grid's cover shape, like a card still loading its cover", () => {
      const wrapper = mount(VirtualBookGrid, {
        props: { books: [{ id: -1, placeholder: true as const }], coverSize: 120, gridGap: 12 },
        global: { provide: { [COVER_ASPECT_RATIO_KEY as symbol]: ref('1/1') } },
      })

      const surface = wrapper.get('[data-testid="book-cover-skeleton"] .book-cover-surface')
      expect(surface.attributes('style')).toContain('aspect-ratio: 1 / 1')
    })

    it('re-emits the scroller update event as a range event', async () => {
      const wrapper = mount(VirtualBookGrid, {
        props: { books: [makeBook(1)], coverSize: 120, gridGap: 12 },
      })

      wrapper.getComponent({ name: 'RecycleScroller' }).vm.$emit('update', 10, 60, 20, 50)
      await wrapper.vm.$nextTick()

      expect(wrapper.emitted('range')).toEqual([[10, 60]])
    })

    it('exposes scrollToIndex which delegates to the scroller', () => {
      const wrapper = mount(VirtualBookGrid, {
        props: { books: [makeBook(1)], coverSize: 120, gridGap: 12 },
      })

      ;(wrapper.vm as unknown as { scrollToIndex: (i: number) => void }).scrollToIndex(42)
      expect(scrollToItemMock).toHaveBeenCalledWith(42, { align: 'start' })
    })

    it('reports index zero at the top and preserves a jump target within the same row', async () => {
      const scrollParent = document.createElement('div')
      scrollParent.style.overflowY = 'auto'
      document.body.append(scrollParent)
      const requestAnimationFrameSpy = vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
        callback(0)
        return 0
      })
      const books = Array.from({ length: 12 }, (_, index) => makeBook(index + 1))
      const wrapper = mount(VirtualBookGrid, {
        attachTo: scrollParent,
        props: { books, coverSize: 120, gridGap: 12 },
      })
      vi.spyOn(scrollParent, 'getBoundingClientRect').mockReturnValue({
        top: 0,
        left: 0,
        right: 600,
        bottom: 800,
        width: 600,
        height: 800,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      })
      vi.spyOn(wrapper.element, 'getBoundingClientRect').mockReturnValue({
        top: 0,
        left: 0,
        right: 600,
        bottom: 1600,
        width: 600,
        height: 1600,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      })

      await nextTick()
      scrollParent.dispatchEvent(new Event('scroll'))

      expect(wrapper.emitted('first-visible-index')).toEqual([[0]])

      ;(wrapper.vm as unknown as { scrollToIndex: (index: number) => void }).scrollToIndex(3)
      scrollParent.dispatchEvent(new Event('scroll'))

      expect(wrapper.emitted('first-visible-index')).toEqual([[0], [3]])

      wrapper.unmount()
      scrollParent.remove()
      requestAnimationFrameSpy.mockRestore()
    })

    it('reserves a compact right gutter for the alphabet rail', () => {
      const wrapper = mount(VirtualBookGrid, {
        props: { books: [makeBook(1)], coverSize: 120, gridGap: 12, railGutter: true },
      })

      expect(wrapper.classes()).toContain('pr-10')
    })

    it('reserves a wider right gutter for the temporal rail', () => {
      const wrapper = mount(VirtualBookGrid, {
        props: { books: [makeBook(1)], coverSize: 120, gridGap: 12, railGutter: true, railGutterKind: 'temporal' },
      })

      expect(wrapper.classes()).toContain('pr-14')
    })

    it('reserves the widest right gutter for categorical labels', () => {
      const wrapper = mount(VirtualBookGrid, {
        props: { books: [makeBook(1)], coverSize: 120, gridGap: 12, railGutter: true, railGutterKind: 'category' },
      })

      expect(wrapper.classes()).toContain('pr-22')
    })
  })

  describe('show-label prop forwarding', () => {
    afterEach(() => {
      displaySettingsState.cardInfoMode.value = 'hover-overlay'
    })

    it('does not pass showLabel when cardInfoMode is hover-overlay', () => {
      displaySettingsState.cardInfoMode.value = 'hover-overlay'

      const wrapper = mount(VirtualBookGrid, {
        props: { books: [makeBook(1)], coverSize: 120, gridGap: 12, virtualized: false },
      })

      expect(wrapper.find('[data-testid="book-card-label-slot"]').exists()).toBe(false)
    })

    it('passes showLabel=true when cardInfoMode is below-cover', () => {
      displaySettingsState.cardInfoMode.value = 'below-cover'

      const wrapper = mount(VirtualBookGrid, {
        props: { books: [makeBook(1)], coverSize: 120, gridGap: 12, virtualized: false },
      })

      expect(wrapper.find('[data-testid="book-card-label-slot"]').exists()).toBe(true)
    })

    it('does not pass showLabel when cardInfoMode is off', () => {
      displaySettingsState.cardInfoMode.value = 'off'

      const wrapper = mount(VirtualBookGrid, {
        props: { books: [makeBook(1)], coverSize: 120, gridGap: 12, virtualized: false },
      })

      expect(wrapper.find('[data-testid="book-card-label-slot"]').exists()).toBe(false)
    })

    it('passes showLabel to CollapsedSeriesCard when cardInfoMode is below-cover', () => {
      displaySettingsState.cardInfoMode.value = 'below-cover'

      const seriesBook = makeBook(1, {
        collapsedSeries: {
          bookCount: 3,
          readCount: 0,
          coverBookIds: [],
          seriesLatestAddedAt: null,
          firstVolumeBookId: null,
          latestVolumeBookId: null,
          firstUnreadBookId: null,
        },
      })
      const wrapper = mount(VirtualBookGrid, {
        props: { books: [seriesBook], coverSize: 120, gridGap: 12, virtualized: false },
      })

      expect(wrapper.find('[data-testid="series-card-label-slot"]').exists()).toBe(true)
    })
  })
})
