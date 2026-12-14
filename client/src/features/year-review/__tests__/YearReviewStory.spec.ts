import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'

vi.mock('vue-echarts', () => ({
  default: { name: 'VChart', props: ['option'], template: '<div class="vchart" />' },
}))

vi.mock('@/stores/theme', () => ({
  useThemeStore: () => ({ appearanceKey: 'test', resolvedTheme: 'light' }),
}))

const shareMock = vi.hoisted(() => vi.fn<(content: unknown, year: number) => Promise<string>>())
vi.mock('../composables/useYearReviewShare', async () => {
  const { ref } = await import('vue')
  return { useYearReviewShare: () => ({ busy: ref(false), share: shareMock }) }
})

import YearReviewStory from '../components/YearReviewStory.vue'
import { installYearReviewMessages, makeEmptyReview, makeReview } from './fixtures'

function mountStory(props: Partial<InstanceType<typeof YearReviewStory>['$props']> = {}) {
  return mount(YearReviewStory, {
    attachTo: document.body,
    props: { year: 2026, years: [2026, 2025], review: makeReview(), status: 'ready', ...props },
  })
}

function activeLabel(wrapper: VueWrapper): string | undefined {
  return wrapper.find('[aria-roledescription]').attributes('aria-label')
}

describe('YearReviewStory', () => {
  beforeAll(installYearReviewMessages)

  beforeEach(() => {
    shareMock.mockReset()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('opens on the first card with one progress segment per card', () => {
    const wrapper = mountStory()
    expect(activeLabel(wrapper)).toBe('Card 1 of 13: Your year in books')
    expect(wrapper.findAll('[role="group"][aria-label="Card 1 of 13"] > div')).toHaveLength(13)
    wrapper.unmount()
  })

  it('moves between cards with the arrow keys and closes on Escape', async () => {
    const wrapper = mountStory()
    const dialog = wrapper.find('[role="dialog"]')
    await dialog.trigger('keydown', { key: 'ArrowRight' })
    expect(activeLabel(wrapper)).toBe('Card 2 of 13: Time with books')
    await dialog.trigger('keydown', { key: 'ArrowLeft' })
    expect(activeLabel(wrapper)).toBe('Card 1 of 13: Your year in books')
    await dialog.trigger('keydown', { key: 'End' })
    expect(activeLabel(wrapper)).toBe('Card 13 of 13: 2026 at a glance')
    await dialog.trigger('keydown', { key: 'Escape' })
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })

  it('goes back on a tap near the left edge and forward elsewhere', async () => {
    const wrapper = mountStory()
    const stage = wrapper.find('[data-testid="year-review-stage"]')
    stage.element.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      width: 300,
      height: 600,
      right: 300,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })
    await stage.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 250, clientY: 300 })
    await stage.trigger('pointerup', { button: 0, pointerId: 1, clientX: 250, clientY: 300 })
    expect(activeLabel(wrapper)).toBe('Card 2 of 13: Time with books')
    await stage.trigger('pointerdown', { button: 0, pointerId: 2, clientX: 20, clientY: 300 })
    await stage.trigger('pointerup', { button: 0, pointerId: 2, clientX: 20, clientY: 300 })
    expect(activeLabel(wrapper)).toBe('Card 1 of 13: Your year in books')
    wrapper.unmount()
  })

  it('asks for another year from the picker', async () => {
    const wrapper = mountStory()
    await wrapper.find('select').setValue('2025')
    expect(wrapper.emitted('changeYear')).toEqual([[2025]])
    wrapper.unmount()
  })

  it('shares the card on screen', async () => {
    shareMock.mockResolvedValue('shared')
    const wrapper = mountStory()
    await wrapper.find('button[aria-label="Share this card as an image"]').trigger('click')
    expect(shareMock).toHaveBeenCalledWith(expect.objectContaining({ id: 'intro' }), 2026)
    wrapper.unmount()
  })

  it('shows one card for a year without reading', () => {
    const wrapper = mountStory({ review: makeEmptyReview() })
    expect(activeLabel(wrapper)).toBe('Card 1 of 1: Your year in books')
    expect(wrapper.text()).toContain('A quiet year')
    wrapper.unmount()
  })

  it('explains an unavailable server and offers retry only for errors', async () => {
    const unavailable = mountStory({ review: null, status: 'unavailable' })
    expect(unavailable.text()).toContain('Year in Review is not available on this server.')
    expect(unavailable.text()).not.toContain('Try again')
    unavailable.unmount()

    const failed = mountStory({ review: null, status: 'error' })
    const retry = failed.findAll('button').find((button) => button.text() === 'Try again')
    await retry!.trigger('click')
    expect(failed.emitted('retry')).toHaveLength(1)
    failed.unmount()
  })
})
