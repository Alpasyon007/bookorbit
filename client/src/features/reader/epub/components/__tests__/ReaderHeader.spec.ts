import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import { compileIcuCatalog } from '@/i18n/icu'
import { bookorbitpp } from '@/locales/en.json'
const storyGuideFragment = { bookorbitpp }
import ReaderHeader from '../ReaderHeader.vue'

i18n.global.locale.value = 'en'
i18n.global.mergeLocaleMessage('en', compileIcuCatalog(storyGuideFragment, 'en'))

const viewport = vi.hoisted(() => ({ isCompact: false }))

vi.mock('@vueuse/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vueuse/core')>()
  const { computed } = await import('vue')
  return { ...actual, useMediaQuery: () => computed(() => viewport.isCompact) }
})

const PopoverStub = defineComponent({
  name: 'SettingsPopover',
  emits: ['update:open'],
  template: '<div><slot /></div>',
})

const SheetStub = defineComponent({
  name: 'SettingsSheet',
  props: { open: { type: Boolean, default: false } },
  emits: ['update:open'],
  template: '<div><slot /></div>',
})

const MenuStub = defineComponent({
  name: 'OverflowDropdown',
  emits: ['update:open'],
  template: '<div><slot /></div>',
})

const MenuItemStub = defineComponent({
  emits: ['select'],
  methods: {
    choose(event: Event) {
      this.$emit('select', event)
    },
  },
  template: '<div role="menuitem" @click="choose"><slot /></div>',
})

const MenuCheckboxItemStub = defineComponent({
  props: { modelValue: { type: Boolean, default: false } },
  emits: ['select'],
  methods: {
    choose(event: Event) {
      this.$emit('select', event)
    },
  },
  template: '<div role="menuitemcheckbox" :aria-checked="String(modelValue)" @click="choose"><slot /></div>',
})

const global = {
  stubs: {
    Tooltip: { template: '<div><slot /></div>' },
    TooltipTrigger: { template: '<div><slot /></div>' },
    TooltipContent: { template: '<div><slot /></div>' },
    Popover: PopoverStub,
    PopoverTrigger: { template: '<div><slot /></div>' },
    PopoverContent: { template: '<div><slot /></div>' },
    ReaderSettingsSheet: SheetStub,
    DropdownMenu: MenuStub,
    DropdownMenuTrigger: { template: '<div><slot /></div>' },
    DropdownMenuContent: { template: '<div role="menu"><slot /></div>' },
    DropdownMenuItem: MenuItemStub,
    DropdownMenuCheckboxItem: MenuCheckboxItemStub,
    DropdownMenuItemIndicator: { template: '<span><slot /></span>' },
  },
}

function menuItem(wrapper: ReturnType<typeof mountHeader>, action: string) {
  return wrapper.find(`[role="menu"] [data-action="${action}"]`)
}

function inlineButton(wrapper: ReturnType<typeof mountHeader>, action: string) {
  return wrapper.find(`button[data-action="${action}"]`)
}

function mountHeader(props: Record<string, unknown> = {}) {
  return mount(ReaderHeader, {
    props: {
      chapterTitle: 'Chapter 4',
      isBookmarked: false,
      settingsOpen: false,
      footerMode: 0,
      ...props,
    },
    slots: { settingsPanel: '<p data-testid="settings-panel">Panel body</p>' },
    global,
  })
}

describe('ReaderHeader', () => {
  it('emits main toolbar actions', async () => {
    i18n.global.locale.value = 'en'
    const wrapper = mountHeader()

    await wrapper.get('button[aria-label="Go back"]').trigger('click')
    await wrapper.get('button[aria-label="Table of contents"]').trigger('click')
    await wrapper.get('button[aria-label="Toggle bookmark"]').trigger('click')
    await wrapper.get('button[aria-label="Search"]').trigger('click')
    await menuItem(wrapper, 'footerMode').trigger('click')
    await menuItem(wrapper, 'help').trigger('click')
    await wrapper.get('button[aria-label="Enter fullscreen"]').trigger('click')
    await menuItem(wrapper, 'tapZones').trigger('click')
    await wrapper.get('button[aria-label="Pin toolbar"]').trigger('click')

    expect(wrapper.emitted('back')?.length).toBe(1)
    expect(wrapper.emitted('toggleSidebar')?.length).toBe(1)
    expect(wrapper.emitted('toggleBookmark')?.length).toBe(1)
    expect(wrapper.emitted('toggleSearch')?.length).toBe(1)
    expect(wrapper.emitted('cycleFooterMode')?.length).toBe(1)
    expect(wrapper.emitted('toggleHelp')?.length).toBe(1)
    expect(wrapper.emitted('toggleFullscreen')?.length).toBe(1)
    expect(wrapper.emitted('toggleTapZones')?.length).toBe(1)
    expect(wrapper.emitted('togglePin')?.length).toBe(1)
  })

  it('exposes whether the current location is bookmarked as a pressed state', async () => {
    i18n.global.locale.value = 'en'
    const wrapper = mountHeader({ isBookmarked: false })

    expect(wrapper.get('button[aria-label="Toggle bookmark"]').attributes('aria-pressed')).toBe('false')

    await wrapper.setProps({ isBookmarked: true })
    expect(wrapper.get('button[aria-label="Toggle bookmark"]').attributes('aria-pressed')).toBe('true')
  })

  describe('settings container', () => {
    it('anchors settings to a popover on wide viewports', () => {
      viewport.isCompact = false
      const wrapper = mountHeader({ settingsOpen: true })

      expect(wrapper.findComponent(PopoverStub).exists()).toBe(true)
      expect(wrapper.findComponent(SheetStub).exists()).toBe(false)

      wrapper.findComponent(PopoverStub).vm.$emit('update:open', false)
      expect(wrapper.emitted('update:settingsOpen')?.[0]).toEqual([false])
    })

    it('drops settings into a bottom sheet on compact viewports', async () => {
      viewport.isCompact = true
      const wrapper = mountHeader()

      expect(wrapper.findComponent(SheetStub).exists()).toBe(true)
      expect(wrapper.findComponent(PopoverStub).exists()).toBe(false)

      await wrapper.get('button[aria-label="Reader settings"]').trigger('click')
      expect(wrapper.emitted('update:settingsOpen')?.[0]).toEqual([true])

      wrapper.findComponent(SheetStub).vm.$emit('update:open', false)
      expect(wrapper.emitted('update:settingsOpen')?.[1]).toEqual([false])

      viewport.isCompact = false
    })

    it('renders the settings panel inside the compact sheet', () => {
      viewport.isCompact = true
      const wrapper = mountHeader({ settingsOpen: true })

      expect(wrapper.findComponent(SheetStub).find('[data-testid="settings-panel"]').exists()).toBe(true)

      viewport.isCompact = false
    })

    it('forwards the open state to the compact sheet', async () => {
      viewport.isCompact = true
      const wrapper = mountHeader()
      expect(wrapper.findComponent(SheetStub).props('open')).toBe(false)

      await wrapper.setProps({ settingsOpen: true })
      expect(wrapper.findComponent(SheetStub).props('open')).toBe(true)

      viewport.isCompact = false
    })

    it('toggles rather than only opening when the compact trigger is pressed', async () => {
      // The compact trigger used to hard-set `true`, so it could never take the panel back down.
      // The wide path gets this for free from PopoverTrigger; the compact path has to do it itself.
      viewport.isCompact = true
      const wrapper = mountHeader({ settingsOpen: true })

      await wrapper.get('button[aria-label="Reader settings"]').trigger('click')

      expect(wrapper.emitted('update:settingsOpen')?.[0]).toEqual([false])

      viewport.isCompact = false
    })
  })

  it('shows the story guide button only when a guide can be served, and toggles it', async () => {
    i18n.global.locale.value = 'en'
    i18n.global.mergeLocaleMessage('en', compileIcuCatalog(storyGuideFragment, 'en'))
    expect(mountHeader().find('button[aria-label="Story guide"]').exists()).toBe(false)

    const wrapper = mountHeader({ storyGuideAvailable: true, storyGuideOpen: true })
    const button = wrapper.get('button[aria-label="Story guide"]')
    expect(button.attributes('aria-pressed')).toBe('true')
    await button.trigger('click')
    expect(wrapper.emitted('toggleStoryGuide')).toHaveLength(1)
  })

  it('hides TTS control when unavailable for current format', () => {
    const wrapper = mount(ReaderHeader, {
      props: {
        chapterTitle: 'Chapter 4',
        isBookmarked: true,
        settingsOpen: false,
        footerMode: 0,
        isTtsAvailable: false,
      },
      global,
    })

    expect(wrapper.find('button[aria-label="Listen with TTS"]').exists()).toBe(false)
  })

  describe('phone layout', () => {
    function mountPhone(props: Record<string, unknown> = {}) {
      viewport.isCompact = true
      return mountHeader({ isTtsAvailable: true, companionAvailable: true, storyGuideAvailable: true, ...props })
    }

    afterEach(() => {
      viewport.isCompact = false
    })

    it('keeps only back, contents, the title, Aa and the overflow menu on the bar', () => {
      const wrapper = mountPhone({ chapterTitle: 'Chapter 4' })

      const inline = wrapper
        .findAll('header button')
        .filter((button) => !button.element.closest('[role="menu"]'))
        .map((button) => button.attributes('aria-label'))
      expect(inline).toEqual(['Go back', 'Table of contents', 'Reader settings', 'More reader actions'])
      expect(wrapper.get('[data-testid="reader-header-title"]').text()).toBe('Chapter 4')
    })

    it('lists every other action in the menu with its label', () => {
      const wrapper = mountPhone()

      const items = wrapper.findAll('[role="menu"] [data-action]').map((item) => [item.attributes('data-action'), item.text()])
      expect(items).toEqual([
        ['bookmark', 'Bookmark this page'],
        ['tts', 'Listen'],
        ['companion', 'Reading companion'],
        ['storyGuide', 'Story guide'],
        ['search', 'Search'],
        ['fullscreen', 'Enter fullscreen'],
      ])
    })

    it('runs the same actions from the menu', async () => {
      const wrapper = mountPhone()

      for (const action of ['bookmark', 'tts', 'companion', 'storyGuide', 'search', 'fullscreen']) {
        await menuItem(wrapper, action).trigger('click')
      }

      expect(wrapper.emitted('toggleBookmark')).toHaveLength(1)
      expect(wrapper.emitted('startTts')).toHaveLength(1)
      expect(wrapper.emitted('toggleCompanion')).toHaveLength(1)
      expect(wrapper.emitted('toggleStoryGuide')).toHaveLength(1)
      expect(wrapper.emitted('toggleSearch')).toHaveLength(1)
      expect(wrapper.emitted('toggleFullscreen')).toHaveLength(1)
    })

    it('reads toggles out as checked menu items', () => {
      const wrapper = mountPhone({ isBookmarked: true, companionOpen: true, storyGuideOpen: false })

      expect(menuItem(wrapper, 'bookmark').attributes()).toMatchObject({ role: 'menuitemcheckbox', 'aria-checked': 'true' })
      expect(menuItem(wrapper, 'companion').attributes('aria-checked')).toBe('true')
      expect(menuItem(wrapper, 'storyGuide').attributes('aria-checked')).toBe('false')
      expect(menuItem(wrapper, 'search').attributes('role')).toBe('menuitem')
    })

    it('keeps the menu to what the reader offers', () => {
      const wrapper = mountPhone({ isTtsAvailable: false, companionAvailable: false, storyGuideAvailable: false })

      expect(wrapper.findAll('[role="menu"] [data-action]').map((item) => item.attributes('data-action'))).toEqual([
        'bookmark',
        'search',
        'fullscreen',
      ])
    })

    it('shows the book title until the chapter is known', () => {
      const wrapper = mountPhone({ chapterTitle: '', bookTitle: 'Middlemarch' })

      expect(wrapper.get('[data-testid="reader-header-title"]').text()).toBe('Middlemarch')
    })

    it('tells the reader while the menu is open, so the bar does not hide under it', () => {
      const wrapper = mountPhone()

      wrapper.findComponent(MenuStub).vm.$emit('update:open', true)
      wrapper.findComponent(MenuStub).vm.$emit('update:open', false)

      expect(wrapper.emitted('update:menuOpen')).toEqual([[true], [false]])
    })
  })

  describe('wide layout', () => {
    it('keeps reading actions inline and moves the rarely used ones into the menu', () => {
      const wrapper = mountHeader({ isTtsAvailable: true, companionAvailable: true })

      for (const action of ['bookmark', 'tts', 'companion', 'search', 'fullscreen', 'pin']) {
        expect(inlineButton(wrapper, action).exists()).toBe(true)
      }
      expect(wrapper.findAll('[role="menu"] [data-action]').map((item) => item.attributes('data-action'))).toEqual(['footerMode', 'tapZones', 'help'])
      expect(menuItem(wrapper, 'tapZones').text()).toBe('Show tap zones')
    })
  })
})
