import { mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it } from 'vitest'

import { i18n } from '@/i18n'
import { compileIcuCatalog } from '@/i18n/icu'
import ReaderHeader from '@/features/reader/epub/components/ReaderHeader.vue'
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

function mountHeader(props: Record<string, unknown>) {
  return mount(ReaderHeader, {
    props: { chapterTitle: 'Chapter 4', isBookmarked: false, settingsOpen: false, footerMode: 0, ...props },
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
  it('shows the header button only when the companion is offered', async () => {
    expect(mountHeader({}).find('button[aria-label="Reading companion"]').exists()).toBe(false)

    const header = mountHeader({ companionAvailable: true, companionOpen: true })
    const button = header.find('button[aria-label="Reading companion"]')
    expect(button.attributes('aria-pressed')).toBe('true')
    await button.trigger('click')
    expect(header.emitted('toggleCompanion')).toHaveLength(1)
  })

  it('offers "Who is this?" for a selection only when reading help can answer', async () => {
    expect(mountPopup({}).find('button[aria-label="Who is this?"]').exists()).toBe(false)

    const popup = mountPopup({ canAskCompanion: true })
    await popup.find('button[aria-label="Who is this?"]').trigger('click')
    expect(popup.emitted('askCompanion')).toHaveLength(1)
  })
})
