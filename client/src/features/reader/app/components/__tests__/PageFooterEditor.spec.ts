import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { i18n } from '@/i18n'
import PageFooterEditor from '../PageFooterEditor.vue'
import { resolvePageFooter, samplePageFooterContext, type PageFooterSettings } from '../../lib/page-footer'

function mountEditor(settings: Partial<PageFooterSettings> = {}) {
  return mount(PageFooterEditor, { props: { layout: resolvePageFooter(settings), context: samplePageFooterContext('The Long Night') } })
}

describe('PageFooterEditor', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
  })

  it('previews the footer with figures from the book', () => {
    const wrapper = mountEditor({ footerCenter: 'chapterTitle' })

    expect(wrapper.get('[data-footer-slot="left"]').text()).toBe('Page 112 of 328')
    expect(wrapper.get('[data-footer-slot="center"]').text()).toBe('The Long Night')
    expect(wrapper.get('[data-footer-slot="right"]').text()).toBe('34%')
    expect(wrapper.get('[data-footer-stat="chapterPagesLeft"]').text()).toContain('9 pages left in chapter')
  })

  it('fills the place picked in the preview', async () => {
    const wrapper = mountEditor()
    await wrapper.get('[data-footer-slot="center"]').trigger('click')
    expect(wrapper.get('[data-footer-slot="center"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('[data-footer-stat="none"]').attributes('aria-pressed')).toBe('true')

    await wrapper.get('[data-footer-stat="clock"]').trigger('click')

    expect(wrapper.emitted('update')).toEqual([[{ footerCenter: 'clock' }]])
  })

  it('applies a ready-made footer in one tap and marks it', async () => {
    const wrapper = mountEditor()
    expect(wrapper.get('[data-footer-style="pages"]').attributes('aria-pressed')).toBe('true')

    await wrapper.get('[data-footer-style="minimal"]').trigger('click')

    const settings = { footerLeft: 'none', footerCenter: 'bookPercent', footerRight: 'none', footerProgress: 'book' } as const
    expect(wrapper.emitted('update')).toEqual([[settings]])
    await wrapper.setProps({ layout: resolvePageFooter(settings) })
    expect(wrapper.get('[data-footer-style="minimal"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('[data-testid="page-footer-editor-progress"]').exists()).toBe(true)
  })

  it('leaves only the two switches while the footer is off', async () => {
    const wrapper = mountEditor({ footerHidden: true })

    expect(wrapper.find('[data-footer-slot]').exists()).toBe(false)
    expect(wrapper.find('[data-footer-stat]').exists()).toBe(false)
    const [footer, title] = wrapper.findAll('[role="switch"]')
    await footer!.trigger('click')
    await title!.trigger('click')
    expect(wrapper.emitted('update')).toEqual([[{ footerHidden: false }], [{ chapterTitleHidden: true }]])
  })
})
