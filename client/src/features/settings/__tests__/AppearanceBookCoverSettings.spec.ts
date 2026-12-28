import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUILT_IN_COVER_SEARCH_SOURCES, GOOGLE_BOOKS_COVER_SEARCH_SOURCE } from '@bookorbit/types'

const coverSearchPreferenceMock = await vi.hoisted(async () => {
  const { ref } = await import('vue')
  return {
    defaultProvider: ref('duckduckgo'),
    isLoading: ref(false),
    isSaving: ref(false),
    load: vi.fn<() => Promise<boolean>>(),
    update: vi.fn<(provider: string) => Promise<boolean>>(),
  }
})

vi.mock('@/features/book/composables/useCoverSearchPreferences', () => ({
  useCoverSearchPreferences: () => coverSearchPreferenceMock,
}))

const sourcesMock = await vi.hoisted(async () => {
  const { shallowRef } = await import('vue')
  const { BUILT_IN_COVER_SEARCH_SOURCES } = await import('@bookorbit/types')
  return { sources: shallowRef(BUILT_IN_COVER_SEARCH_SOURCES), load: vi.fn<() => Promise<void>>() }
})

vi.mock('@/features/book/composables/useCoverSearchSources', () => ({ useCoverSearchSources: () => sourcesMock }))

const demoState = vi.hoisted(() => ({ publicDemo: false }))
vi.mock('@/composables/usePublicDemo', async () => {
  const { computed } = await import('vue')
  return { usePublicDemo: () => ({ publicDemo: computed(() => demoState.publicDemo) }) }
})

import AppearanceBookCoverSettings from '../AppearanceBookCoverSettings.vue'
import { useDisplaySettings } from '@/composables/useDisplaySettings'

const { showSpineOnComics, bookDetailCoverTint } = useDisplaySettings()

const ToggleSwitchStub = {
  name: 'ToggleSwitch',
  props: ['modelValue'],
  emits: ['update:modelValue'],
  template: '<button data-testid="toggle" :data-on="modelValue" @click="$emit(\'update:modelValue\', !modelValue)" />',
}

function mountSettings() {
  return mount(AppearanceBookCoverSettings, {
    global: {
      stubs: { ToggleSwitch: ToggleSwitchStub },
    },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  coverSearchPreferenceMock.defaultProvider.value = 'duckduckgo'
  coverSearchPreferenceMock.isLoading.value = false
  coverSearchPreferenceMock.isSaving.value = false
  coverSearchPreferenceMock.load.mockResolvedValue(true)
  coverSearchPreferenceMock.update.mockResolvedValue(true)
  sourcesMock.sources.value = BUILT_IN_COVER_SEARCH_SOURCES
  sourcesMock.load.mockResolvedValue(undefined)
})

afterEach(() => {
  demoState.publicDemo = false
  showSpineOnComics.value = false
  bookDetailCoverTint.value = 'off'
})

describe('AppearanceBookCoverSettings', () => {
  it('loads and saves the default cover search provider', async () => {
    const wrapper = mountSettings()

    expect(coverSearchPreferenceMock.load).toHaveBeenCalledOnce()

    await wrapper.find('#default-cover-search-provider').setValue('itunes')

    expect(coverSearchPreferenceMock.update).toHaveBeenCalledWith('itunes')
  })

  it('shows a saved Google Books key as the listed source and falls back when it is not offered', async () => {
    coverSearchPreferenceMock.defaultProvider.value = 'metadata:google'
    sourcesMock.sources.value = [...BUILT_IN_COVER_SEARCH_SOURCES, GOOGLE_BOOKS_COVER_SEARCH_SOURCE]
    const wrapper = mountSettings()
    const select = wrapper.get<HTMLSelectElement>('#default-cover-search-provider')

    expect(sourcesMock.load).toHaveBeenCalledOnce()
    expect(select.findAll('option').filter((option) => option.text() === 'Google Books')).toHaveLength(1)
    expect(select.element.value).toBe('google')

    await select.setValue('google')
    expect(coverSearchPreferenceMock.update).toHaveBeenCalledWith('google')

    sourcesMock.sources.value = BUILT_IN_COVER_SEARCH_SOURCES
    await nextTick()
    expect(select.element.value).toBe('duckduckgo')
  })

  it('neither shows nor loads the cover search provider for a public demo visitor', () => {
    demoState.publicDemo = true
    const wrapper = mountSettings()

    expect(wrapper.find('#default-cover-search-provider').exists()).toBe(false)
    expect(coverSearchPreferenceMock.load).not.toHaveBeenCalled()
    expect(sourcesMock.load).not.toHaveBeenCalled()
  })

  it('reflects and toggles showSpineOnComics from the dedicated switch', async () => {
    const wrapper = mountSettings()

    const row = wrapper.findAll('.flex.items-center.justify-between').find((r) => r.text().includes('Show spine on comics'))
    expect(row).toBeTruthy()

    const toggle = row!.find('[data-testid="toggle"]')
    expect(toggle.attributes('data-on')).toBe('false')

    await toggle.trigger('click')
    expect(showSpineOnComics.value).toBe(true)
  })

  it('selects a book detail cover tint mode', async () => {
    const wrapper = mountSettings()

    const section = wrapper.findAll('div').find((d) => d.text().startsWith('Book details cover tint'))
    const buttons = section!.findAll('button')
    expect(buttons.map((b) => b.text())).toEqual([
      'OffPlain card background',
      "One colourThe cover's dominant colour only",
      "Two coloursAdds the cover's accent colour when it has a distinct one",
    ])

    await buttons[2]!.trigger('click')
    expect(bookDetailCoverTint.value).toBe('duotone')

    await buttons[0]!.trigger('click')
    expect(bookDetailCoverTint.value).toBe('off')
  })
})
