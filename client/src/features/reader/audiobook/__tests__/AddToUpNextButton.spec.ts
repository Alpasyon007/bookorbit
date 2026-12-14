import { ref } from 'vue'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AddToUpNextButton from '../AddToUpNextButton.vue'
import { resetUpNextForTests, useUpNext, type UpNextItem } from '../composables/useUpNext'

vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: ref({ id: 1 }) }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const ITEM: UpNextItem = { bookId: 5, fileId: 51, title: 'Echoes', authors: ['Ada Vance'], coverVersion: null }

describe('AddToUpNextButton', () => {
  beforeEach(() => {
    localStorage.clear()
    resetUpNextForTests()
  })

  it('adds the book to Up Next and takes it out again', async () => {
    const wrapper = mount(AddToUpNextButton, { props: { item: ITEM } })
    const button = wrapper.get('[data-testid="add-to-up-next"]')
    expect(button.text()).toContain('bookorbitpp.audiobook.upNext.add')

    await button.trigger('click')
    expect(useUpNext().has(5)).toBe(true)
    expect(button.attributes('aria-pressed')).toBe('true')
    expect(button.text()).toContain('bookorbitpp.audiobook.upNext.removeFromQueue')

    await button.trigger('click')
    expect(useUpNext().has(5)).toBe(false)
  })
})
