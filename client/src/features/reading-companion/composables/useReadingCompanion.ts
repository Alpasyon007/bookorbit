import { computed, getCurrentScope, onScopeDispose, ref } from 'vue'
import { Permission, READING_HELP_MAX_PASSAGE_LENGTH, READING_HELP_MAX_TERM_LENGTH, type ReadingHelpRequest } from '@bookorbit/types'

import { i18n } from '@/i18n'
import { createUuid } from '@/lib/uuid'
import { useAuth } from '@/features/auth/composables/useAuth'
import { usePermissions } from '@/features/auth/composables/usePermissions'

import { isAbortError, ReadingHelpError, streamReadingHelp, type CompanionErrorCode } from '../api/reading-help.api'
import { createHistoryStore, MAX_ENTRIES_PER_BOOK, type CompanionEntry, type CompanionMode, type CompanionNote } from '../lib/history-store'
import { chapterPassages, cleanTerm, normalizeText, notePieces, passageCharBudget, stopPassage, termPassages } from '../lib/passages'
import type { CompanionChapter, ReadingCompanionTextSource } from '../lib/text-source'
import { useReadingHelpInfo } from './useReadingHelpInfo'

export interface UseReadingCompanionOptions {
  fileId: number
  source: ReadingCompanionTextSource
  /** False where the companion is not wired in: nothing is fetched and the entry points stay hidden. */
  enabled?: boolean
  /** Where answers are kept between visits; the browser's local storage when left out. */
  storage?: Storage | null
}

export type CompanionChapterState = { status: 'working' } | { status: 'short' } | { status: 'error'; errorCode: CompanionErrorCode | 'NO_TEXT' }

type QuotaCode = 'READING_HELP_BUDGET' | 'READING_HELP_READER_CAP'

/** Shorter than this, a chapter (a title page, a dedication) is not worth a note. */
const MIN_NOTE_CHARS = 400
/** Pieces one chapter note may take, so a very long chapter costs a bounded number of requests. */
const MAX_NOTE_PIECES = 4
/** Chapters one "summarize the rest" run works through before it stops and lets the reader decide. */
const MAX_NOTES_PER_RUN = 20
/** Requests kept in memory so "Ask more carefully" asks about the very same passages. */
const MAX_REMEMBERED_REQUESTS = 8
const LANGUAGE_PATTERN = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/
/** Errors that would hit every next chapter too, so a run of notes stops at the first one. */
const RUN_STOPPING_ERRORS = new Set<string>([
  'READING_HELP_OFF',
  'READING_HELP_BUDGET',
  'READING_HELP_READER_CAP',
  'APP_ONLY',
  'NETWORK',
  'RATE_LIMITED',
  'UNAVAILABLE',
])

type BuildResult = ReadingHelpRequest | 'not-found' | 'no-text'

/**
 * State of the spoiler-free reading companion for one open book: the recap, "who is this?" and
 * chapter questions, the answers so far (kept per book on this device), and chapter notes. Every
 * request carries only text that ends at the page on screen; see `ReadingCompanionTextSource`.
 */
export function useReadingCompanion(options: UseReadingCompanionOptions) {
  const { fileId, source } = options
  const enabled = options.enabled !== false
  const { user } = useAuth()
  const { hasPermission } = usePermissions()
  const helpInfo = useReadingHelpInfo()
  const store = createHistoryStore(String(user.value?.id ?? 'anonymous'), options.storage)

  const open = ref(false)
  const mode = ref<CompanionMode>('recap')
  const whoDraft = ref('')
  const askDraft = ref('')
  const entries = ref<CompanionEntry[]>(enabled ? store.entries(fileId) : [])
  const notes = ref<Record<string, CompanionNote>>(enabled ? store.notes(fileId) : {})
  const chapters = ref<CompanionChapter[] | null>(null)
  const chaptersLoading = ref(false)
  const chapterStates = ref<Record<string, CompanionChapterState>>({})
  const summarizing = ref<{ done: number; total: number } | null>(null)
  const quotaCode = ref<QuotaCode | null>(null)

  const requests = new Map<string, ReadingHelpRequest>()
  let askController: AbortController | null = null
  let notesController: AbortController | null = null

  const info = helpInfo.info
  const canManageAi = computed(() => hasPermission(Permission.ManageAppSettings))
  /** Whether the reader offers the companion at all: readers see it once it is on, admins also while it is off. */
  const available = computed(() => enabled && info.value?.supported === true && (info.value.enabled || canManageAi.value))
  const ready = computed(() => info.value?.supported === true && info.value.enabled)
  const canAskCarefully = computed(() => ready.value && info.value?.careful === true)
  const asking = computed(() => entries.value.some((entry) => entry.status === 'streaming'))
  const pendingChapters = computed(() =>
    (chapters.value ?? []).filter((chapter) => !notes.value[chapter.key] && chapterStates.value[chapter.key]?.status !== 'short'),
  )

  if (enabled) void helpInfo.ensure()

  function entriesFor(which: CompanionMode): CompanionEntry[] {
    return entries.value.filter((entry) => entry.mode === which)
  }

  function show(which?: CompanionMode) {
    if (which) mode.value = which
    open.value = true
    void helpInfo.ensure()
  }

  function close() {
    open.value = false
  }

  function toggle() {
    if (open.value) close()
    else show()
  }

  function setMode(which: CompanionMode) {
    mode.value = which
  }

  function setDraft(which: Exclude<CompanionMode, 'recap'>, value: string) {
    if (which === 'who') whoDraft.value = value
    else askDraft.value = value
  }

  /** "Who is this?" from the reader's text selection. */
  function askFromSelection(text: string) {
    const term = cleanTerm(text, READING_HELP_MAX_TERM_LENGTH)
    if (!term) return
    whoDraft.value = term
    show('who')
    void askWho(term)
  }

  function recapStop(): Promise<void> {
    return ask('recap', null)
  }

  function askWho(raw: string): Promise<void> {
    const term = cleanTerm(raw, READING_HELP_MAX_TERM_LENGTH)
    return term ? ask('who', term) : Promise.resolve()
  }

  function askChapter(raw: string): Promise<void> {
    const term = cleanTerm(raw, READING_HELP_MAX_TERM_LENGTH)
    return term ? ask('ask', term) : Promise.resolve()
  }

  /** Asks the same thing again with the Careful model, as a new answer under the old one. */
  function askCarefully(entryId: string): Promise<void> {
    const entry = entries.value.find((candidate) => candidate.id === entryId)
    if (!entry) return Promise.resolve()
    return ask(entry.mode, entry.term, { careful: true, request: requests.get(entryId) })
  }

  function cancel() {
    askController?.abort()
    askController = null
  }

  function clearHistory() {
    cancel()
    stopSummaries()
    entries.value = []
    notes.value = {}
    chapterStates.value = {}
    requests.clear()
    store.clear(fileId)
  }

  async function ask(which: CompanionMode, term: string | null, extra: { careful?: boolean; request?: ReadingHelpRequest } = {}): Promise<void> {
    cancel()
    const position = source.position()
    if (entries.value.length >= MAX_ENTRIES_PER_BOOK) entries.value = entries.value.slice(0, MAX_ENTRIES_PER_BOOK - 1)
    entries.value.unshift({
      id: createUuid(),
      mode: which,
      term,
      answer: '',
      status: 'streaming',
      errorCode: null,
      careful: extra.careful === true,
      cached: false,
      chapterLabel: position?.chapterLabel ?? null,
      fraction: position?.fraction ?? null,
      createdAt: Date.now(),
    })
    // The reactive copy: changes through it reach the panel as the answer streams in.
    const live = entries.value[0]!
    if (!position && !extra.request) {
      fail(live, 'NO_POSITION')
      return
    }

    const controller = new AbortController()
    askController = controller
    try {
      await helpInfo.ensure()
      let budget = currentBudget()
      for (let attempt = 0; attempt < 2; attempt++) {
        const built = attempt === 0 && extra.request ? extra.request : await buildSafely(which, term, budget)
        if (controller.signal.aborted) throw new DOMException('cancelled', 'AbortError')
        if (built === 'not-found') {
          live.status = 'not-found'
          persistEntries()
          return
        }
        if (built === 'no-text') {
          fail(live, 'NO_TEXT')
          return
        }
        const request: ReadingHelpRequest = { ...built, careful: extra.careful === true ? true : undefined }
        remember(live.id, request)
        try {
          live.answer = ''
          const answer = await streamReadingHelp(request, {
            signal: controller.signal,
            onDelta: (text) => {
              live.answer += text
            },
          })
          live.answer = answer.text
          live.cached = answer.cached
          live.careful = answer.careful
          live.status = 'done'
          if (!answer.cached) quotaCode.value = null
          persistEntries()
          return
        } catch (error) {
          if (!(error instanceof ReadingHelpError) || error.code !== 'READING_HELP_TOO_LONG' || attempt > 0) throw error
          budget = Math.floor(budget / 2)
        }
      }
    } catch (error) {
      if (isAbortError(error)) {
        entries.value = entries.value.filter((entry) => entry.id !== live.id)
        return
      }
      fail(live, errorCodeOf(error))
    } finally {
      if (askController === controller) askController = null
    }
  }

  /** A book whose text cannot be read reads as one with no text: there is nothing to send. */
  async function buildSafely(which: CompanionMode, term: string | null, budget: number): Promise<BuildResult> {
    try {
      return await build(which, term, budget)
    } catch {
      return 'no-text'
    }
  }

  async function build(which: CompanionMode, term: string | null, budget: number): Promise<BuildResult> {
    const base = { fileId, language: answerLanguage() }
    if (which === 'recap') {
      const limit = Math.min(READING_HELP_MAX_PASSAGE_LENGTH, budget)
      const passage = stopPassage(await source.recentText(limit), limit)
      return passage ? { ...base, kind: 'recap-stop', passages: [passage] } : 'no-text'
    }
    if (!term) return 'no-text'
    if (which === 'who') {
      const stretches = await source.textSoFar()
      if (stretches.length === 0) return 'no-text'
      const passages = termPassages(stretches, term, { budget })
      return passages.length > 0 ? { ...base, kind: 'term', term, scope: 'book', passages } : 'not-found'
    }
    const chapter = await source.chapterSoFar()
    if (!normalizeText(chapter)) return 'no-text'
    const passages = chapterPassages(chapter, term, { budget })
    return passages.length > 0 ? { ...base, kind: 'term', term, scope: 'chapter', passages } : 'not-found'
  }

  async function loadChapters(): Promise<void> {
    if (chaptersLoading.value) return
    chaptersLoading.value = true
    try {
      chapters.value = await source.finishedChapters()
    } catch {
      chapters.value = []
    } finally {
      chaptersLoading.value = false
    }
  }

  function summarizeChapter(key: string): Promise<boolean> {
    if (summarizing.value) return Promise.resolve(false)
    notesController?.abort()
    const controller = new AbortController()
    notesController = controller
    return writeNote(key, controller.signal).finally(() => {
      if (notesController === controller) notesController = null
    })
  }

  /** Notes on finished chapters that have none yet, one at a time, up to `MAX_NOTES_PER_RUN`. */
  async function summarizeRemaining(): Promise<void> {
    if (summarizing.value) return
    const todo = pendingChapters.value.slice(0, MAX_NOTES_PER_RUN)
    if (todo.length === 0) return
    notesController?.abort()
    const controller = new AbortController()
    notesController = controller
    let done = 0
    summarizing.value = { done, total: todo.length }
    try {
      for (const chapter of todo) {
        const written = await writeNote(chapter.key, controller.signal)
        if (controller.signal.aborted) break
        const state = chapterStates.value[chapter.key]
        if (!written && state?.status === 'error' && RUN_STOPPING_ERRORS.has(state.errorCode)) break
        done += 1
        summarizing.value = { done, total: todo.length }
      }
    } finally {
      summarizing.value = null
      if (notesController === controller) notesController = null
    }
  }

  function stopSummaries() {
    notesController?.abort()
    notesController = null
  }

  async function writeNote(key: string, signal: AbortSignal): Promise<boolean> {
    chapterStates.value = { ...chapterStates.value, [key]: { status: 'working' } }
    try {
      await helpInfo.ensure()
      const text = await source.chapterText(key).catch(() => null)
      if (text === null) {
        setChapterState(key, { status: 'error', errorCode: 'NO_TEXT' })
        return false
      }
      if (normalizeText(text).length < MIN_NOTE_CHARS) {
        setChapterState(key, { status: 'short' })
        return true
      }
      let budget = currentBudget()
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const parts: string[] = []
          for (const piece of notePieces(text, Math.min(READING_HELP_MAX_PASSAGE_LENGTH, budget), MAX_NOTE_PIECES)) {
            const answer = await streamReadingHelp({ kind: 'recap-note', fileId, language: answerLanguage(), passages: [piece] }, { signal })
            parts.push(answer.text)
            if (!answer.cached) quotaCode.value = null
          }
          const note: CompanionNote = { text: parts.join('\n'), careful: false, createdAt: Date.now() }
          notes.value = { ...notes.value, [key]: note }
          store.saveNote(fileId, key, note)
          setChapterState(key, null)
          return true
        } catch (error) {
          if (!(error instanceof ReadingHelpError) || error.code !== 'READING_HELP_TOO_LONG' || attempt > 0) throw error
          budget = Math.floor(budget / 2)
        }
      }
      return false
    } catch (error) {
      if (isAbortError(error)) {
        setChapterState(key, null)
        return false
      }
      const code = errorCodeOf(error)
      sideEffects(code)
      setChapterState(key, { status: 'error', errorCode: code })
      return false
    }
  }

  function setChapterState(key: string, state: CompanionChapterState | null) {
    const next = { ...chapterStates.value }
    if (state) next[key] = state
    else delete next[key]
    chapterStates.value = next
  }

  function fail(entry: CompanionEntry, code: CompanionEntry['errorCode']) {
    entry.status = 'error'
    entry.errorCode = code
    if (code) sideEffects(code)
  }

  /** Refusals that say something about the server, not just this question. */
  function sideEffects(code: string) {
    if (code === 'READING_HELP_OFF') helpInfo.markOff()
    else if (code === 'READING_HELP_CAREFUL_OFF') helpInfo.markCarefulOff()
    else if (code === 'READING_HELP_BUDGET' || code === 'READING_HELP_READER_CAP') quotaCode.value = code
  }

  function persistEntries() {
    store.saveEntries(fileId, entries.value)
  }

  function remember(id: string, request: ReadingHelpRequest) {
    requests.set(id, request)
    while (requests.size > MAX_REMEMBERED_REQUESTS) requests.delete(requests.keys().next().value!)
  }

  function currentBudget(): number {
    return passageCharBudget(info.value?.passageTokens ?? 0, source.bookLanguage())
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      cancel()
      stopSummaries()
    })
  }

  return {
    open,
    mode,
    whoDraft,
    askDraft,
    entries,
    notes,
    chapters,
    chaptersLoading,
    chapterStates,
    summarizing,
    pendingChapters,
    quotaCode,
    info,
    infoLoading: helpInfo.loading,
    infoFailed: helpInfo.failed,
    available,
    ready,
    canAskCarefully,
    canManageAi,
    asking,
    entriesFor,
    show,
    close,
    toggle,
    setMode,
    setDraft,
    askFromSelection,
    recapStop,
    askWho,
    askChapter,
    askCarefully,
    cancel,
    clearHistory,
    loadChapters,
    summarizeChapter,
    summarizeRemaining,
    stopSummaries,
    refreshInfo: helpInfo.refresh,
  }
}

export type ReadingCompanion = ReturnType<typeof useReadingCompanion>

/** The reader's interface language, which is what answers are written in. */
function answerLanguage(): string {
  const locale = String(i18n.global.locale.value ?? '')
  return LANGUAGE_PATTERN.test(locale) ? locale : 'en'
}

function errorCodeOf(error: unknown): CompanionErrorCode {
  return error instanceof ReadingHelpError ? error.code : 'READING_HELP_PROVIDER'
}
