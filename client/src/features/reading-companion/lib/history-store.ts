import type { CompanionErrorCode } from '../api/reading-help.api'

export type CompanionMode = 'recap' | 'who' | 'ask'

export type CompanionEntryStatus = 'streaming' | 'done' | 'error' | 'not-found'

export interface CompanionEntry {
  id: string
  mode: CompanionMode
  /** The name or term asked about; null for a recap. */
  term: string | null
  answer: string
  status: CompanionEntryStatus
  errorCode: CompanionErrorCode | 'NO_TEXT' | 'NO_POSITION' | null
  careful: boolean
  cached: boolean
  /** Where the reader was when asking, so an old answer reads as of that place. */
  chapterLabel: string | null
  fraction: number | null
  createdAt: number
}

export interface CompanionNote {
  text: string
  careful: boolean
  createdAt: number
}

interface BookHistory {
  touchedAt: number
  entries: CompanionEntry[]
  notes: Record<string, CompanionNote>
}

interface StoredHistory {
  version: 1
  books: Record<string, BookHistory>
}

export const MAX_ENTRIES_PER_BOOK = 30
export const MAX_NOTES_PER_BOOK = 300
export const MAX_BOOKS = 25
/** Stays well inside the browser's per-origin storage, which other features share. */
const MAX_STORED_CHARS = 1_500_000
const STORAGE_PREFIX = 'bookorbitpp:reading-companion:v1:'

/**
 * Answers and chapter notes per book, kept on this device so reopening a book shows them again.
 * Only finished answers are stored. Bounded per book, by number of books (least recently used go
 * first) and by total size.
 */
export function createHistoryStore(userKey: string, storage: Storage | null = safeStorage()) {
  const key = `${STORAGE_PREFIX}${userKey}`

  function read(): StoredHistory {
    if (!storage) return empty()
    try {
      const parsed = JSON.parse(storage.getItem(key) ?? 'null') as StoredHistory | null
      return parsed?.version === 1 && parsed.books && typeof parsed.books === 'object' ? parsed : empty()
    } catch {
      return empty()
    }
  }

  function write(history: StoredHistory) {
    if (!storage) return
    const books = Object.entries(history.books).sort(([, a], [, b]) => b.touchedAt - a.touchedAt)
    let kept = books.slice(0, MAX_BOOKS)
    let serialized = JSON.stringify({ version: 1, books: Object.fromEntries(kept) })
    while (serialized.length > MAX_STORED_CHARS && kept.length > 1) {
      kept = kept.slice(0, -1)
      serialized = JSON.stringify({ version: 1, books: Object.fromEntries(kept) })
    }
    try {
      storage.setItem(key, serialized)
    } catch {
      // Storage full or blocked: the history simply is not kept on this device.
    }
  }

  function book(fileId: number, history = read()): BookHistory {
    const stored = history.books[String(fileId)]
    return {
      touchedAt: stored?.touchedAt ?? 0,
      entries: Array.isArray(stored?.entries) ? stored.entries : [],
      notes: stored?.notes && typeof stored.notes === 'object' ? stored.notes : {},
    }
  }

  function update(fileId: number, change: (current: BookHistory) => BookHistory) {
    const history = read()
    const next = change(book(fileId, history))
    // Strictly increasing, so books saved within the same millisecond still have an order.
    const latest = Math.max(0, ...Object.values(history.books).map((stored) => stored.touchedAt ?? 0))
    history.books[String(fileId)] = {
      touchedAt: Math.max(Date.now(), latest + 1),
      entries: next.entries.filter(isKeepable).slice(0, MAX_ENTRIES_PER_BOOK),
      notes: newestNotes(next.notes),
    }
    write(history)
  }

  return {
    entries: (fileId: number): CompanionEntry[] => book(fileId).entries.filter(isKeepable),
    notes: (fileId: number): Record<string, CompanionNote> => book(fileId).notes,
    /** Newest first, as the companion lists them. */
    saveEntries(fileId: number, entries: CompanionEntry[]) {
      update(fileId, (current) => ({ ...current, entries }))
    },
    saveNote(fileId: number, chapterKey: string, note: CompanionNote) {
      update(fileId, (current) => ({ ...current, notes: { ...current.notes, [chapterKey]: note } }))
    },
    clear(fileId: number) {
      const history = read()
      delete history.books[String(fileId)]
      write(history)
    },
  }
}

export type HistoryStore = ReturnType<typeof createHistoryStore>

function isKeepable(entry: CompanionEntry): boolean {
  return entry.status === 'done' || entry.status === 'not-found'
}

function newestNotes(notes: Record<string, CompanionNote>): Record<string, CompanionNote> {
  const all = Object.entries(notes)
  if (all.length <= MAX_NOTES_PER_BOOK) return notes
  return Object.fromEntries(all.sort(([, a], [, b]) => b.createdAt - a.createdAt).slice(0, MAX_NOTES_PER_BOOK))
}

function empty(): StoredHistory {
  return { version: 1, books: {} }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
