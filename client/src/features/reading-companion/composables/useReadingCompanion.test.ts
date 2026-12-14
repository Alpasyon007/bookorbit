import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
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

import { ReadingHelpError } from '../api/reading-help.api'
import type { ReadingCompanionTextSource } from '../lib/text-source'
import { useReadingCompanion } from './useReadingCompanion'
import { resetReadingHelpInfo } from './useReadingHelpInfo'

const LONG_CHAPTER = Array.from({ length: 30 }, (_, index) => `Anna bakes bread on day ${index}.`).join('\n')

function fakeSource(overrides: Partial<ReadingCompanionTextSource> = {}): ReadingCompanionTextSource {
  return {
    position: () => ({ index: 4, chapterLabel: 'Chapter 4', fraction: 0.4 }),
    bookLanguage: () => 'en',
    textSoFar: async () => ['Anna opened the bakery.', 'Bob came in. Anna smiled.'],
    recentText: async () => 'Bob came in. Anna smiled.',
    chapterSoFar: async () => 'Bob came in. Anna smiled.',
    finishedChapters: async () => [
      { key: 's0', label: null, ordinal: 1 },
      { key: 's1', label: 'One', ordinal: 2 },
      { key: 's2', label: 'Two', ordinal: 3 },
    ],
    chapterText: async (key) => (key === 's0' ? 'Title page' : LONG_CHAPTER),
    ...overrides,
  }
}

function answered(text: string, extra: { cached?: boolean; careful?: boolean } = {}) {
  return async (_request: ReadingHelpRequest, options?: { onDelta?: (text: string) => void }) => {
    options?.onDelta?.(text)
    return { text, cached: extra.cached ?? false, careful: extra.careful ?? false }
  }
}

function companion(source = fakeSource(), enabled = true) {
  return useReadingCompanion({ fileId: 9, source, enabled })
}

function lastRequest(): ReadingHelpRequest {
  return streamMock.mock.calls.at(-1)![0] as ReadingHelpRequest
}

beforeEach(() => {
  resetReadingHelpInfo()
  localStorage.clear()
  streamMock.mockReset()
  infoMock.mockReset()
  hasPermission.mockReturnValue(false)
  infoMock.mockResolvedValue({ supported: true, enabled: true, careful: true, passageTokens: 8000 })
})

describe('useReadingCompanion', () => {
  it('is offered to readers once reading help is on, and to admins while it is off', async () => {
    const reader = companion()
    await vi.waitFor(() => expect(reader.available.value).toBe(true))

    resetReadingHelpInfo()
    infoMock.mockResolvedValue({ supported: true, enabled: false, careful: false, passageTokens: 8000 })
    const offForReader = companion()
    await vi.waitFor(() => expect(offForReader.info.value).not.toBeNull())
    expect(offForReader.available.value).toBe(false)

    hasPermission.mockReturnValue(true)
    const offForAdmin = companion()
    expect(offForAdmin.available.value).toBe(true)
    expect(offForAdmin.ready.value).toBe(false)
  })

  it('stays out of readers it is not wired into', () => {
    const idle = companion(fakeSource(), false)
    expect(infoMock).not.toHaveBeenCalled()
    expect(idle.available.value).toBe(false)
  })

  it('answers "who is this" from mentions in the pages read, and keeps the answer', async () => {
    streamMock.mockImplementation(answered('Anna runs the bakery.'))
    const state = companion()
    await state.askWho('  Anna ')

    expect(lastRequest()).toMatchObject({ kind: 'term', fileId: 9, language: 'en', term: 'Anna', scope: 'book' })
    expect(lastRequest().passages.join('\n')).toContain('Anna smiled.')
    expect(state.entries.value[0]).toMatchObject({
      mode: 'who',
      term: 'Anna',
      status: 'done',
      answer: 'Anna runs the bakery.',
      chapterLabel: 'Chapter 4',
    })
    expect(companion().entries.value[0]).toMatchObject({ answer: 'Anna runs the bakery.' })
  })

  it('says a name has not appeared without asking the server', async () => {
    const state = companion()
    await state.askWho('Gandalf')
    expect(streamMock).not.toHaveBeenCalled()
    expect(state.entries.value[0]).toMatchObject({ status: 'not-found', term: 'Gandalf' })
  })

  it('asks about the chapter on screen with the chapter scope', async () => {
    streamMock.mockImplementation(answered('Bob visits Anna.'))
    const state = companion()
    await state.askChapter('Bob')
    expect(lastRequest()).toMatchObject({ kind: 'term', term: 'Bob', scope: 'chapter', passages: ['Bob came in. Anna smiled.'] })
  })

  it('recaps where the reader stopped with one passage', async () => {
    streamMock.mockImplementation(answered('Bob comes in.'))
    const state = companion()
    await state.recapStop()
    expect(lastRequest()).toMatchObject({ kind: 'recap-stop', passages: ['Bob came in. Anna smiled.'] })
    expect(state.entriesFor('recap')).toHaveLength(1)
  })

  it('opens on "who is this" from a selection', async () => {
    streamMock.mockImplementation(answered('Anna runs the bakery.'))
    const state = companion()
    state.askFromSelection('Anna\n')
    expect(state.open.value).toBe(true)
    expect(state.mode.value).toBe('who')
    expect(state.whoDraft.value).toBe('Anna')
    await vi.waitFor(() => expect(state.entries.value[0]?.status).toBe('done'))
  })

  it('asks the same passages again with the careful model', async () => {
    streamMock.mockImplementation(answered('Anna runs the bakery.'))
    const state = companion()
    await state.askWho('Anna')
    const first = lastRequest()
    streamMock.mockImplementation(answered('Anna, the baker, greets Bob.', { careful: true }))
    await state.askCarefully(state.entries.value[0]!.id)

    expect(lastRequest()).toEqual({ ...first, careful: true })
    expect(state.entries.value[0]).toMatchObject({ careful: true, status: 'done' })
    expect(state.entries.value).toHaveLength(2)
  })

  it('turns itself off when the server says reading help is off', async () => {
    streamMock.mockRejectedValue(new ReadingHelpError('READING_HELP_OFF', 'off', 403))
    const state = companion()
    await state.askWho('Anna')
    expect(state.entries.value[0]).toMatchObject({ status: 'error', errorCode: 'READING_HELP_OFF' })
    expect(state.ready.value).toBe(false)
  })

  it('shows a quota notice when the month is used up', async () => {
    streamMock.mockRejectedValue(new ReadingHelpError('READING_HELP_READER_CAP', 'cap', 429))
    const state = companion()
    await state.recapStop()
    expect(state.quotaCode.value).toBe('READING_HELP_READER_CAP')
    expect(companion().entries.value).toEqual([])
  })

  it('asks once more with fewer passages when they do not fit the model', async () => {
    streamMock.mockRejectedValueOnce(new ReadingHelpError('READING_HELP_TOO_LONG', 'long', 422)).mockImplementation(answered('Short.'))
    const state = companion()
    await state.askWho('Anna')
    expect(streamMock).toHaveBeenCalledTimes(2)
    expect(state.entries.value[0]?.status).toBe('done')
  })

  it('drops an answer the reader stopped', async () => {
    streamMock.mockImplementation(
      (_request: ReadingHelpRequest, options: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(new DOMException('stopped', 'AbortError')))
        }),
    )
    const state = companion()
    const pending = state.askWho('Anna')
    await vi.waitFor(() => expect(streamMock).toHaveBeenCalled())
    state.cancel()
    await pending
    expect(state.entries.value).toEqual([])
  })

  it('writes notes on finished chapters, skipping ones too short to note', async () => {
    streamMock.mockImplementation(answered('Anna bakes.'))
    const state = companion()
    await state.loadChapters()
    expect(state.pendingChapters.value).toHaveLength(3)
    await state.summarizeRemaining()

    expect(streamMock).toHaveBeenCalledTimes(2)
    expect(lastRequest()).toMatchObject({ kind: 'recap-note', passages: [LONG_CHAPTER] })
    expect(state.notes.value.s1?.text).toBe('Anna bakes.')
    expect(state.chapterStates.value.s0).toEqual({ status: 'short' })
    expect(state.pendingChapters.value).toEqual([])
    expect(state.summarizing.value).toBeNull()
  })

  it('stops a run of notes when the budget runs out', async () => {
    streamMock.mockRejectedValue(new ReadingHelpError('READING_HELP_BUDGET', 'budget', 403))
    const state = companion()
    await state.loadChapters()
    await state.summarizeRemaining()
    expect(streamMock).toHaveBeenCalledTimes(1)
    expect(state.chapterStates.value.s1).toEqual({ status: 'error', errorCode: 'READING_HELP_BUDGET' })
    expect(state.quotaCode.value).toBe('READING_HELP_BUDGET')
  })

  it('clears what it kept for the book', async () => {
    streamMock.mockImplementation(answered('Anna runs the bakery.'))
    const state = companion()
    await state.askWho('Anna')
    state.clearHistory()
    expect(state.entries.value).toEqual([])
    expect(companion().entries.value).toEqual([])
  })
})
