import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import AppReaderBottomBar from '../AppReaderBottomBar.vue'
import AppReaderPage from '../AppReaderPage.vue'
import AppReaderSheet from '../AppReaderSheet.vue'
import AppReaderTopBar from '../AppReaderTopBar.vue'
import { resolvePageFooter, samplePageFooterContext, type PageFooterSettings } from '../../lib/page-footer'

beforeEach(() => {
  i18n.global.locale.value = 'en'
})

describe('AppReaderTopBar', () => {
  function mountBar(props: Partial<InstanceType<typeof AppReaderTopBar>['$props']> = {}) {
    return mount(AppReaderTopBar, {
      props: { bookTitle: 'The Lantern Keeper', chapterTitle: 'The Storm', isBookmarked: false, isPinned: false, ...props },
    })
  }

  it('names the book over the chapter, or the chapter alone until the book is known', async () => {
    const wrapper = mountBar()
    expect(wrapper.findAll('[data-testid="app-reader-title"] p').map((line) => line.text())).toEqual(['The Lantern Keeper', 'The Storm'])

    await wrapper.setProps({ bookTitle: '' })
    expect(wrapper.findAll('[data-testid="app-reader-title"] p').map((line) => line.text())).toEqual(['The Storm'])
  })

  it('has no fullscreen button, as the app always fills the screen', () => {
    const names = mountBar({ peekMode: true })
      .findAll('button')
      .map((button) => button.attributes('aria-label') ?? button.text())
    expect(names).toEqual(['Go back', 'Start reading', 'Toggle bookmark'])
  })
})

describe('AppReaderBottomBar', () => {
  function mountBar(props: Partial<InstanceType<typeof AppReaderBottomBar>['$props']> = {}) {
    return mount(AppReaderBottomBar, {
      props: {
        chapterTitle: 'The Storm',
        fraction: 0.34,
        sectionIndex: 1,
        totalSections: 3,
        sectionFractions: [0, 0.3, 0.7, 1],
        locationTotal: 200,
        navigationLocked: false,
        isPinned: false,
        listenAvailable: true,
        listening: false,
        companionAvailable: true,
        companionOpen: false,
        storyGuideAvailable: true,
        storyGuideOpen: false,
        ...props,
      },
    })
  }

  function actionIds(wrapper: ReturnType<typeof mountBar>) {
    return wrapper.findAll('[data-action]').map((button) => button.attributes('data-action'))
  }

  it('offers only what the book and server can do', async () => {
    const wrapper = mountBar()
    expect(actionIds(wrapper)).toEqual(['contents', 'search', 'listen', 'companion', 'storyGuide', 'display'])

    await wrapper.setProps({ listenAvailable: false, companionAvailable: false, storyGuideAvailable: false })
    expect(actionIds(wrapper)).toEqual(['contents', 'search', 'display'])
  })

  it('previews the place while dragging and goes there once let go', async () => {
    const wrapper = mountBar()
    const scrubber = wrapper.get<HTMLInputElement>('input[type="range"]')
    scrubber.element.value = '0.5'
    await scrubber.trigger('input')

    expect(wrapper.get('[data-testid="app-reader-position"]').text()).toBe('50% · page 101 of 200')
    expect(wrapper.emitted('seek')).toBeUndefined()

    await scrubber.trigger('change')
    expect(wrapper.emitted('seek')).toEqual([[0.5]])
  })

  it('goes to a typed page', async () => {
    const wrapper = mountBar()
    await wrapper.get('[data-testid="app-reader-position"]').trigger('click')
    const input = wrapper.get('input[type="text"]')
    await input.setValue('p51')
    await input.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('seek')).toEqual([[0.25]])
    expect(wrapper.find('input[type="text"]').exists()).toBe(false)
  })

  it('stays put while narration holds the page', () => {
    const wrapper = mountBar({ navigationLocked: true })

    expect(wrapper.get('input[type="range"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button[aria-label="Next section"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button[aria-label="Previous section"]').attributes('disabled')).toBeDefined()
  })

  it('drops the chapter marks once they would run together', () => {
    const marks = (count: number) =>
      mountBar({ sectionFractions: Array.from({ length: count }, (_, index) => index / count) }).findAll('span.bg-card')
    expect(marks(4)).toHaveLength(3)
    expect(marks(120)).toHaveLength(0)
  })
})

describe('AppReaderPage', () => {
  function mountPage(settings: Partial<PageFooterSettings> = {}) {
    return mount(AppReaderPage, {
      props: { layout: resolvePageFooter(settings), context: samplePageFooterContext('The Long Night'), sideMargin: 5, maxWidth: 720 },
    })
  }

  it('draws the chosen figures with the chapter title above the text', () => {
    const wrapper = mountPage({ footerCenter: 'chapterPagesLeft', footerProgress: 'book' })

    expect(wrapper.get('[data-testid="app-page-title"]').text()).toBe('The Long Night')
    expect(wrapper.findAll('[data-testid="app-page-footer"] span').map((figure) => figure.text())).toEqual([
      'Page 112 of 328',
      '9 pages left in chapter',
      '34%',
    ])
    expect(wrapper.get('[data-testid="app-page-progress"] div').attributes('style')).toContain('width: 34%')
  })

  it('leaves out what the reader turned off', () => {
    const wrapper = mountPage({ footerHidden: true, chapterTitleHidden: true })

    expect(wrapper.find('[data-testid="app-page-title"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="app-page-footer"]').exists()).toBe(false)
  })

  it('counts a tap on the footer as a tap on the page', async () => {
    const wrapper = mountPage()
    await wrapper.get('[data-testid="app-page-footer"]').trigger('click')

    expect(wrapper.emitted('tap')).toHaveLength(1)
  })
})

describe('AppReaderSheet', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'setPointerCapture').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  function mountSheet(canReset = false) {
    return mount(AppReaderSheet, { props: { open: true, label: 'Reader settings', canReset }, slots: { default: 'content' } })
  }

  async function drag(wrapper: ReturnType<typeof mountSheet>, distance: number) {
    const handle = wrapper.get('[data-testid="app-reader-sheet-handle"]')
    await handle.trigger('pointerdown', { clientY: 400, isPrimary: true })
    await handle.trigger('pointermove', { clientY: 400 + distance })
    await handle.trigger('pointerup', { clientY: 400 + distance })
  }

  it('closes when pulled down far enough, and settles back otherwise', async () => {
    const wrapper = mountSheet()
    await drag(wrapper, 30)
    expect(wrapper.emitted('close')).toBeUndefined()

    await drag(wrapper, 120)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('offers a reset only once the book has settings of its own', async () => {
    expect(mountSheet().find('[data-testid="app-reader-reset"]').exists()).toBe(false)

    const wrapper = mountSheet(true)
    await wrapper.get('[data-testid="app-reader-reset"]').trigger('click')
    expect(wrapper.emitted('reset')).toHaveLength(1)
  })
})
