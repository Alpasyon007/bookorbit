import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => vi.fn<(url: string, init?: RequestInit) => Promise<Response>>())
const permissions = vi.hoisted(() => ({ canFix: false }))
vi.mock('@/lib/api', () => ({ api, NetworkError: class NetworkError extends Error {} }))
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => permissions.canFix }),
}))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn<(message: string) => void>(), error: vi.fn<(message: string) => void>() } }))

import { i18n } from '@/i18n'
import { compileIcuCatalog } from '@/i18n/icu'
import { bookorbitpp } from '@/locales/en.json'
const messages = { bookorbitpp }
import StoryGuideReaderPanel from './StoryGuideReaderPanel.vue'
import { clearStoryEditsCache } from '../composables/useStoryEdits'
import { clearStoryGuideContentCache } from '../composables/useStoryGuideContent'
import { clearStoryGuideFixesCache } from '../composables/useStoryGuideFixes'
import { storyGuideFixture } from './lib/story-guide-fixture.test-helper'
import type { StoryGuideReaderLocation } from './lib/story-guide-position'

const CONTENT = '/api/v1/bookorbitpp/books/files/70/story-guide'
const EDITS = '/api/v1/bookorbitpp/books/7/story-edits'

let guideMissing = false
let wrapper: VueWrapper | null = null

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

function answer(url: string, init?: RequestInit): Response {
  const body = init?.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : {}
  const id = decodeURIComponent(url.split('/').pop()!.split('?')[0]!)
  if (url.startsWith(`${CONTENT}/fixes/`)) return json({ ...body, id, deleted: body.deleted ?? false })
  if (url.startsWith(`${CONTENT}/fixes`)) return json({ fixes: [], cursor: '0', hasMore: false, orphans: [], rematched: {} })
  if (url.startsWith(CONTENT)) return guideMissing ? json({ reason: 'none' }, 404) : json(storyGuideFixture(), 200, { ETag: '"g1"' })
  if (url.startsWith(`${EDITS}/`)) return json({ ...body, id })
  if (url.startsWith(EDITS)) return json({ edits: [], cursor: '0', hasMore: false })
  return json({ message: 'unexpected' }, 500)
}

function calls(prefix: string, method = 'GET') {
  return api.mock.calls.filter(([url, init]) => url.startsWith(prefix) && (init?.method ?? 'GET') === method)
}

async function mountPanel(location: StoryGuideReaderLocation | null = { section: { current: 3 } }) {
  wrapper = mount(StoryGuideReaderPanel, {
    props: { open: true, bookId: 7, fileId: 70, location, progress: 0.4 },
    attachTo: document.body,
  })
  await flushPromises()
}

function body(): string {
  return document.body.textContent ?? ''
}

function buttonWithText(text: string): HTMLButtonElement {
  const button = [...document.body.querySelectorAll('button')].find((candidate) => candidate.textContent?.trim().startsWith(text))
  if (!button) throw new Error(`No button "${text}"`)
  return button
}

async function click(element: HTMLElement) {
  element.click()
  await flushPromises()
}

beforeAll(() => {
  i18n.global.mergeLocaleMessage('en', compileIcuCatalog(messages, 'en'))
})

beforeEach(() => {
  guideMissing = false
  permissions.canFix = false
  clearStoryGuideContentCache()
  clearStoryGuideFixesCache()
  clearStoryEditsCache()
  api.mockReset()
  api.mockImplementation((url, init) => Promise.resolve(answer(url, init)))
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

describe('StoryGuideReaderPanel', () => {
  it('shows only what the reader has reached', async () => {
    await mountPanel()
    expect(body()).toContain('Story guide')
    expect(body()).toContain('Up to Chapter Two')
    expect(body()).toContain('Holmes')
    expect(body()).toContain('the detective')
    expect(body()).toContain('Watson')
    expect(body()).not.toContain('Moriarty')
    expect(body()).not.toContain('Sherlock')
    expect(body()).not.toContain('Deduction')
    expect(calls(`${CONTENT}/fixes`)).toHaveLength(0)
  })

  it('opens an entry with what holds now and its relationships', async () => {
    await mountPanel()
    await click(buttonWithText('Holmes'))
    expect(body()).toContain('A consulting detective.')
    expect(body()).not.toContain('who solved the case')
    expect(body()).toContain('friend of')
    expect(body()).not.toContain('Fix for everyone')
    await click(buttonWithText('Watson'))
    expect(body()).toContain('A doctor back from the war.')
  })

  it('saves the reader’s own note on an entry', async () => {
    await mountPanel()
    await click(buttonWithText('Holmes'))
    await click(buttonWithText('Edit for me'))
    const note = document.body.querySelector('textarea')!
    note.value = 'Plays the violin'
    note.dispatchEvent(new Event('input'))
    await click(buttonWithText('Save'))

    const [[url, init]] = calls(EDITS, 'PUT')
    expect(url).toMatch(new RegExp(`^${EDITS}/[0-9a-f-]{36}$`))
    expect(JSON.parse(init!.body as string)).toMatchObject({
      kind: 'note',
      data: { text: 'Plays the violin', target: { key: 'holmes', names: ['sherlock-holmes', 'holmes'] } },
      position: 0.4,
    })
    expect(body()).toContain('Your note')
    expect(body()).toContain('Plays the violin')
  })

  it('searches what the reader has reached', async () => {
    await mountPanel()
    const search = document.body.querySelector<HTMLInputElement>('input[type="search"]')!
    search.value = 'bak'
    search.dispatchEvent(new Event('input'))
    await new Promise((resolve) => setTimeout(resolve, 260))
    await flushPromises()
    expect(body()).toContain('Baker Street')
    expect(body()).not.toContain('Watson')

    search.value = 'moriarty'
    search.dispatchEvent(new Event('input'))
    await new Promise((resolve) => setTimeout(resolve, 260))
    await flushPromises()
    expect(body()).toContain('Nothing matches')
  })

  it('lets a guide builder fix an entry for everyone, then reads the guide again', async () => {
    permissions.canFix = true
    await mountPanel()
    expect(calls(`${CONTENT}/fixes`)).toHaveLength(1)
    await click(buttonWithText('Watson'))
    await click(buttonWithText('Fix for everyone'))
    const action = document.body.querySelector<HTMLSelectElement>('select')!
    action.value = 'hide'
    action.dispatchEvent(new Event('change'))
    await flushPromises()
    await click(buttonWithText('Save fix'))

    const [[url, init]] = calls(`${CONTENT}/fixes/`, 'PUT')
    expect(url).toMatch(new RegExp(`^${CONTENT}/fixes/[0-9a-f-]{36}$`))
    expect(JSON.parse(init!.body as string)).toMatchObject({ kind: 'hide', target: { key: 'watson' }, data: {} })
    const reads = calls(`${CONTENT}?`)
    expect(reads).toHaveLength(2)
    expect(reads[1]![1]).toMatchObject({ headers: { 'If-None-Match': '"g1"' } })
  })

  it('says when the book has no guide', async () => {
    guideMissing = true
    await mountPanel()
    expect(body()).toContain("This book doesn't have a story guide yet.")
    expect(calls(EDITS)).toHaveLength(0)
  })

  it('waits for a page before showing anything', async () => {
    await mountPanel(null)
    expect(body()).toContain('Turn a page to see the guide for where you are.')
    expect(body()).not.toContain('Holmes')
  })

  it('reads nothing while closed', async () => {
    wrapper = mount(StoryGuideReaderPanel, {
      props: { open: false, bookId: 7, fileId: 70, location: { section: { current: 3 } } },
      attachTo: document.body,
    })
    await flushPromises()
    expect(api).not.toHaveBeenCalled()
  })
})
