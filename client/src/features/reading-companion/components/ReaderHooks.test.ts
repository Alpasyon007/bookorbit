import { mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it } from 'vitest'

import { i18n } from '@/i18n'
import { compileIcuCatalog } from '@/i18n/icu'
import AppReaderBottomBar from '@/features/reader/app/components/AppReaderBottomBar.vue'
import SelectionPopup from '@/features/reader/epub/components/SelectionPopup.vue'
import { bookorbitpp } from '@/locales/en.json'
const fragment = { bookorbitpp }

const passThrough = { template: '<div><slot /></div>' }
const stubs = {
  teleport: true,
  Tooltip: passThrough,
  TooltipTrigger: passThrough,
  TooltipContent: passThrough,
  Popover: passThrough,
  PopoverTrigger: passThrough,
  PopoverContent: passThrough,
  ReaderSettingsSheet: passThrough,
}

beforeAll(() => {
  i18n.global.mergeLocaleMessage('en', compileIcuCatalog(fragment, 'en'))
})

function mountBar(companionAvailable: boolean) {
  return mount(AppReaderBottomBar, {
    props: {
      chapterTitle: 'Chapter 4',
      fraction: 0.4,
      sectionIndex: 3,
      totalSections: 10,
      sectionFractions: [],
      locationTotal: 100,
      navigationLocked: false,
      isPinned: false,
      listenAvailable: false,
      listening: false,
      companionAvailable,
      companionOpen: false,
      storyGuideAvailable: false,
      storyGuideOpen: false,
    },
    global: { stubs },
  })
}

function mountPopup(props: Record<string, unknown>) {
  return mount(SelectionPopup, {
    props: {
      visible: true,
      getAnchor: () => ({ x: 100, top: 200, bottom: 220 }),
      selectedText: 'Anna',
      overlappingAnnotationId: null,
      isTtsAvailable: false,
      ...props,
    },
    global: { stubs },
  })
}

describe('reader hooks for the reading companion', () => {
  it('shows the button in the app reader only when the companion is offered', async () => {
    const companionButton = (bar: ReturnType<typeof mountBar>) => bar.findAll('button').find((button) => button.text() === 'Ask')
    expect(companionButton(mountBar(false))).toBeUndefined()

    const bar = mountBar(true)
    await companionButton(bar)!.trigger('click')
    expect(bar.emitted('toggleCompanion')).toHaveLength(1)
  })

  it('offers "Who is this?" for a selection only when reading help can answer', async () => {
    expect(mountPopup({}).find('button[aria-label="Who is this?"]').exists()).toBe(false)

    const popup = mountPopup({ canAskCompanion: true })
    await popup.find('button[aria-label="Who is this?"]').trigger('click')
    expect(popup.emitted('askCompanion')).toHaveLength(1)
  })
})
