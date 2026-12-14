import { beforeAll, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { NotebookEntry, NotebookHighlightEntry } from '@bookorbit/types'
import NotebookEntryCard from '../NotebookEntryCard.vue'
import { installNotebookMessages } from '../../__tests__/notebook-i18n'

const stubs = {
  RouterLink: { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' },
  AnnotationBookThumb: { template: '<span />' },
}

const highlight: NotebookHighlightEntry = {
  kind: 'highlight',
  id: 3,
  bookId: 9,
  clientId: null,
  createdAt: '2024-01-01T10:00:00.000Z',
  updatedAt: '2024-01-01T10:00:00.000Z',
  text: 'Fear is the mind-killer.',
  color: '#FACC15',
  style: 'highlight',
  note: 'Litany',
  chapterTitle: 'Chapter 1',
  cfi: null,
  positionStatus: 'repaired',
  origin: 'kobo',
  starredAt: '2024-01-02T10:00:00.000Z',
}

function mountCard(entry: NotebookEntry, props: Record<string, unknown> = {}) {
  return mount(NotebookEntryCard, { props: { entry, ...props }, global: { stubs } })
}

describe('NotebookEntryCard', () => {
  beforeAll(installNotebookMessages)

  it('draws a highlight with its note, colour, chapter, source and flags', () => {
    const wrapper = mountCard(highlight, { book: { id: 9, title: 'Dune', author: 'Frank Herbert' } })
    const text = wrapper.text()

    expect(text).toContain('Highlight')
    expect(text).toContain('Fear is the mind-killer.')
    expect(text).toContain('Litany')
    expect(text).toContain('Chapter 1')
    expect(text).toContain('Kobo')
    expect(text).toContain('Yellow')
    expect(text).toContain('Approximate position')
    expect(text).toContain('Dune')
    expect(wrapper.find('[aria-label="Starred"]').exists()).toBe(true)
  })

  it('draws a journal entry with its quote and position', () => {
    const wrapper = mountCard({
      kind: 'journal',
      id: 4,
      bookId: 9,
      clientId: '44444444-4444-4444-8444-444444444444',
      createdAt: '2024-01-01T10:00:00.000Z',
      updatedAt: '2024-01-03T10:00:00.000Z',
      body: 'Paul is changing.',
      quote: 'The spice must flow.',
      chapterTitle: null,
      positionPercent: 42.4,
      cfi: null,
      positionSeconds: null,
    })

    expect(wrapper.text()).toContain('Journal entry')
    expect(wrapper.text()).toContain('The spice must flow.')
    expect(wrapper.text()).toContain('Paul is changing.')
    expect(wrapper.text()).toContain('42%')
    expect(wrapper.text()).toContain('edited')
  })

  it('draws a review with its rating', () => {
    const wrapper = mountCard({
      kind: 'review',
      id: 9,
      bookId: 9,
      clientId: null,
      createdAt: '2024-01-01T10:00:00.000Z',
      updatedAt: '2024-01-01T10:00:00.000Z',
      body: 'A classic.',
      rating: 4,
    })

    expect(wrapper.text()).toContain('A classic.')
    expect(wrapper.find('[role="img"]').exists()).toBe(true)
  })

  it('hides the book on a single-book page and offers only the allowed actions', async () => {
    const wrapper = mountCard(highlight, { showBook: false, canTrash: true, readerLocation: { name: 'reader' } })

    expect(wrapper.find('[data-testid="entry-book-link"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Open in book"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Edit"]').exists()).toBe(false)

    await wrapper.get('[data-testid="entry-trash"]').trigger('click')
    expect(wrapper.emitted('trash')?.[0]).toEqual([highlight])
  })
})
