import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import type { ReaderState } from '@/features/reader/epub/composables/useReaderState'
import AppReaderSettings from '../AppReaderSettings.vue'
import { resolvePageFooter, samplePageFooterContext } from '../../lib/page-footer'

function makeState(overrides: Partial<ReaderState> = {}): ReaderState {
  return {
    fontSize: 16,
    lineHeight: 1.5,
    paragraphSpacing: 0,
    letterSpacing: null,
    wordSpacing: null,
    textIndent: null,
    fontFamily: null,
    fontWeight: 400,
    fontStyle: 'normal',
    maxColumnCount: 2,
    gap: 0.05,
    maxInlineSize: 720,
    maxBlockSize: 1440,
    justify: true,
    hyphenate: true,
    isDark: false,
    themeName: 'default',
    flow: 'paginated',
    fixedLayoutSpread: 'auto',
    ...overrides,
  }
}

function mountSettings(state: Partial<ReaderState> = {}, isFixedLayout = false) {
  return mount(AppReaderSettings, {
    props: {
      state: makeState(state),
      isFixedLayout,
      controlsPinned: false,
      pageFooter: resolvePageFooter({}),
      footerContext: samplePageFooterContext('The Long Night'),
      turnStyle: 'slide',
      tapZones: 'sides',
    },
  })
}

function stubScreen(width: number, landscape: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: width >= Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) && (!query.includes('landscape') || landscape),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}

function tabNames(wrapper: VueWrapper) {
  return wrapper.findAll('[role="tab"]').map((tab) => tab.text())
}

async function openTab(wrapper: VueWrapper, name: string) {
  await wrapper
    .findAll('[role="tab"]')
    .find((tab) => tab.text() === name)!
    .trigger('click')
}

function settingNames(wrapper: VueWrapper) {
  return wrapper.findAll('[data-setting]').map((row) => row.attributes('data-setting'))
}

async function step(wrapper: VueWrapper, setting: string, direction: 'less' | 'more') {
  await wrapper.get(`[data-setting="${setting}"]`).findAll('button')[direction === 'less' ? 0 : 1]!.trigger('click')
}

describe('AppReaderSettings', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    stubScreen(412, false)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('opens on the theme and changes the page at once', async () => {
    const wrapper = mountSettings()
    expect(tabNames(wrapper)).toEqual(['Theme', 'Text', 'Layout', 'Footer'])
    expect(wrapper.get('[data-theme-name="default"]').attributes('aria-pressed')).toBe('true')

    await wrapper.get('[data-theme-name="sepia"]').trigger('click')

    expect(wrapper.emitted('update')).toEqual([[{ themeName: 'sepia' }]])
  })

  it('steps the text size and stops at its limits', async () => {
    const wrapper = mountSettings({ fontSize: 31 })
    await openTab(wrapper, 'Text')
    await step(wrapper, 'fontSize', 'more')
    expect(wrapper.emitted('update')).toEqual([[{ fontSize: 32 }]])

    await wrapper.setProps({ state: makeState({ fontSize: 32 }) })
    expect(wrapper.get('[data-setting="fontSize"]').findAll('button')[1]!.attributes('disabled')).toBeDefined()
  })

  it('steps fractions without drifting', async () => {
    const wrapper = mountSettings({ lineHeight: 1.1 })
    await openTab(wrapper, 'Text')
    await step(wrapper, 'lineHeight', 'more')

    expect(wrapper.emitted('update')).toEqual([[{ lineHeight: 1.2 }]])
  })

  it('leaves spacing to the book until it is stepped, and hands it back below zero', async () => {
    const wrapper = mountSettings()
    await openTab(wrapper, 'Text')
    expect(wrapper.get('[data-setting="letterSpacing"]').text()).toContain('Book')
    await step(wrapper, 'letterSpacing', 'more')

    await wrapper.setProps({ state: makeState({ letterSpacing: 0 }) })
    await step(wrapper, 'letterSpacing', 'less')

    expect(wrapper.emitted('update')).toEqual([[{ letterSpacing: 0 }], [{ letterSpacing: null }]])
  })

  it('picks a typeface and its style', async () => {
    const wrapper = mountSettings()
    await openTab(wrapper, 'Text')
    await wrapper.get('button[aria-label="Serif"]').trigger('click')
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Bold')!
      .trigger('click')

    const updates = wrapper.emitted('update')!.map(([update]) => update as Partial<ReaderState>)
    expect(updates[0]?.fontFamily).toMatch(/serif/i)
    expect(updates[1]).toEqual({ fontWeight: 700, fontStyle: 'normal' })
  })

  it('offers line length and columns only where the screen is wide enough for them', async () => {
    const phone = mountSettings()
    await openTab(phone, 'Layout')
    expect(settingNames(phone)).toEqual(['gap'])

    stubScreen(900, true)
    const tablet = mountSettings()
    await openTab(tablet, 'Layout')
    expect(settingNames(tablet)).toEqual(['gap', 'maxInlineSize', 'maxColumnCount'])
  })

  it('leaves text and footer out of image-based books', async () => {
    const wrapper = mountSettings({}, true)
    expect(tabNames(wrapper)).toEqual(['Theme', 'Layout'])

    await openTab(wrapper, 'Layout')
    expect(settingNames(wrapper)).toEqual([])
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Single page')!
      .trigger('click')
    expect(wrapper.emitted('update')).toEqual([[{ fixedLayoutSpread: 'none' }]])
  })

  it('chooses how pages turn, and only where there are pages', async () => {
    const wrapper = mountSettings()
    await openTab(wrapper, 'Layout')
    expect(wrapper.get('[data-tap-zones="sides"]').attributes('aria-pressed')).toBe('true')
    await wrapper.get('[data-tap-zones="forward"]').trigger('click')
    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Fade')!
      .trigger('click')

    expect(wrapper.emitted('update:tapZones')).toEqual([['forward']])
    expect(wrapper.emitted('update:turnStyle')).toEqual([['fade']])

    await wrapper.setProps({ state: makeState({ flow: 'scrolled' }) })
    expect(wrapper.find('[data-testid="page-turn-settings"]').exists()).toBe(false)

    await wrapper.setProps({ isFixedLayout: true })
    expect(wrapper.find('[data-testid="page-turn-settings"]').exists()).toBe(true)
  })

  it('pins the controls and passes footer choices on', async () => {
    const wrapper = mountSettings()
    await openTab(wrapper, 'Layout')
    await wrapper.get('[role="switch"]').trigger('click')
    await openTab(wrapper, 'Footer')
    await wrapper.get('[data-footer-stat="clock"]').trigger('click')

    expect(wrapper.emitted('update:controlsPinned')).toEqual([[true]])
    expect(wrapper.emitted('updatePageFooter')).toEqual([[{ footerLeft: 'clock' }]])
  })
})
