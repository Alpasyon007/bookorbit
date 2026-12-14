import type { NotebookEntry, NotebookHighlightEntry, NotebookJournalItem } from '@bookorbit/types'
import { restoreJournalEntry, trashJournalEntry } from './book-journal.api'
import { restoreHighlight, trashHighlight } from './highlight.api'

export type TrashableNotebookEntry = NotebookHighlightEntry | NotebookJournalItem

/** Only highlights and journal entries have a trash; bookmarks and reviews are edited where they live. */
export function isTrashableEntry(entry: NotebookEntry): entry is TrashableNotebookEntry {
  return entry.kind === 'highlight' || entry.kind === 'journal'
}

export function trashNotebookEntry(entry: TrashableNotebookEntry): Promise<void> {
  return entry.kind === 'journal' ? trashJournalEntry(entry.bookId, entry.clientId) : trashHighlight(entry.bookId, entry.id)
}

export async function restoreNotebookEntry(entry: TrashableNotebookEntry): Promise<void> {
  if (entry.kind === 'journal') await restoreJournalEntry(entry.bookId, entry.clientId)
  else await restoreHighlight(entry.id)
}
