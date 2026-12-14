import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { h, ref } from 'vue'
import type { ReadingHelpRequest } from '@bookorbit/types'
import type { ReadingHelpAnswer, ReadingHelpServerInfo } from '../api/reading-help.api'

const { streamMock, infoMock, hasPermission } = vi.hoisted(() => ({
  streamMock:
    vi.fn<(request: ReadingHelpRequest, options: { signal: AbortSignal; onDelta?: (text: string) => void }) => Promise<ReadingHelpAnswer>>(),
  infoMock: vi.fn<(signal?: AbortSignal) => Promise<ReadingHelpServerInfo>>(),
  hasPermission: vi.fn<(name: string) => boolean>(() => false),
}))

vi.mock('../api/reading-help.api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/reading-help.api')>()),
  streamReadingHelp: streamMock,
  fetchReadingHelpInfo: infoMock,
}))
vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: ref({ id: 1 }) }) }))
vi.mock('@/features/auth/composables/usePermissions', () => ({ usePermissions: () => ({ hasPermission }) }))

import { i18n } from '@/i18n'
import { compileIcuCatalog } from '@/i18n/icu'
import { bookorbitpp } from '@/locales/en.json'
const fragment = { bookorbitpp }
import { useReadingCompanion } from '../composables/useReadingCompanion'
import { resetReadingHelpInfo } from '../composables/useReadingHelpInfo'
import type { ReadingCompanionTextSource } from '../lib/text-source'
import ReadingCompanionContent from './ReadingCompanionContent.vue'

const source: ReadingCompanionTextSource = {
  position: () => ({ index: 2, chapterLabel: 'Two', fraction: 0.5 }),
  bookLanguage: () => 'en',
  textSoFar: async () => ['Anna opened the bakery.'],
  recentText: async () => 'Anna opened the bakery.',
  chapterSoFar: async () => 'Anna opened the bakery.',
  finishedChapters: async () => [{ key: 's1', label: 'One', ordinal: 1 }],
  chapterText: async () => 'Anna opened the bakery. '.repeat(40),
}

function mountContent(slots: Record<string, () => unknown> = {}) {
  const companion = useReadingCompanion({ fileId: 3, source })
  const wrapper = mount(ReadingCompanionContent, {
    props: { companion, showClose: true },
    slots,
    global: { stubs: { RouterLink: RouterLinkStub, ConfirmDialog: true } },
  })
  return { companion, wrapper }
}

function buttonWithText(wrapper: ReturnType<typeof mountContent>['wrapper'], text: string) {
  const button = wrapper.findAll('button').find((candidate) => candidate.text().includes(text))
  if (!button) throw new Error(`no button "${text}"`)
  return button
}

beforeAll(() => {
  i18n.global.mergeLocaleMessage('en', compileIcuCatalog(fragment, 'en'))
})

beforeEach(() => {
  resetReadingHelpInfo()
  localStorage.clear()
  streamMock.mockReset()
  infoMock.mockReset()
  hasPermission.mockReturnValue(false)
  infoMock.mockResolvedValue({ supported: true, enabled: true, careful: false, passageTokens: 8000 })
})

describe('ReadingCompanionContent', () => {
  it('asks "who is this" and shows the streamed answer', async () => {
    streamMock.mockImplementation(async (_request: ReadingHelpRequest, options: { onDelta?: (text: string) => void }) => {
      options.onDelta?.('Anna runs the bakery.')
      return { text: 'Anna runs the bakery.', cached: false, careful: false }
    })
    const { wrapper } = mountContent()
    await flushPromises()

    await buttonWithText(wrapper, 'Who is this?').trigger('click')
    await wrapper.find('input').setValue('Anna')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(streamMock).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('Who or what is Anna?')
    expect(wrapper.text()).toContain('Anna runs the bakery.')
    expect(wrapper.text()).toContain('Asked at Two')
  })

  it('tells an admin how to turn reading help on', async () => {
    infoMock.mockResolvedValue({ supported: true, enabled: false, careful: false, passageTokens: 8000 })
    hasPermission.mockReturnValue(true)
    const { wrapper } = mountContent()
    await flushPromises()

    expect(wrapper.text()).toContain('Reading help is off')
    expect(wrapper.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'settings-admin-ai' })
  })

  it('tells a reader when the server has no reading help', async () => {
    infoMock.mockResolvedValue({ supported: false, enabled: false, careful: false, passageTokens: 8000 })
    const { wrapper } = mountContent()
    await flushPromises()
    expect(wrapper.text()).toContain('Reading help is not available on this server.')
  })

  it('lists finished chapters for notes in the recap', async () => {
    const { wrapper } = mountContent()
    await flushPromises()
    expect(wrapper.text()).toContain('Recap where I stopped')
    expect(wrapper.text()).toContain('One')
    expect(wrapper.text()).toContain('Summarize 1 chapter')
  })

  it('shows a second panel under its own tab', async () => {
    const { wrapper } = mountContent({ 'story-guide': () => h('p', 'Guide content') })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Guide content')

    await buttonWithText(wrapper, 'Story guide').trigger('click')
    expect(wrapper.text()).toContain('Guide content')
    expect(wrapper.text()).not.toContain('Recap where I stopped')
  })

  it('closes from its close button', async () => {
    const { wrapper } = mountContent()
    await wrapper.find('button[aria-label="Close reading companion"]').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
