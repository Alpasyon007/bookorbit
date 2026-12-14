import type { BookJournalEntry, BookJournalEntryCreate, BookJournalEntryUpdate, BookJournalStatus } from '@bookorbit/types'
import { apiJson, apiSend, jsonBody } from '@/lib/api-json'

const ERR = 'bookorbitpp.notebook.journal.errors'

function base(bookId: number): string {
  return `/api/v1/books/${bookId}/journal`
}

function entryPath(bookId: number, clientId: string): string {
  return `${base(bookId)}/${encodeURIComponent(clientId)}`
}

export function listJournalEntries(bookId: number, status: BookJournalStatus = 'active'): Promise<BookJournalEntry[]> {
  const query = status === 'active' ? '' : `?status=${status}`
  return apiJson<BookJournalEntry[]>(`${base(bookId)}${query}`, undefined, `${ERR}.load`)
}

/** Idempotent on `clientId`: resending a create the client never saw answered returns the stored entry. */
export function createJournalEntry(bookId: number, payload: BookJournalEntryCreate): Promise<BookJournalEntry> {
  return apiJson<BookJournalEntry>(base(bookId), jsonBody('POST', payload), `${ERR}.create`)
}

export function updateJournalEntry(bookId: number, clientId: string, patch: BookJournalEntryUpdate): Promise<BookJournalEntry> {
  return apiJson<BookJournalEntry>(entryPath(bookId, clientId), jsonBody('PATCH', patch), `${ERR}.update`)
}

export function trashJournalEntry(bookId: number, clientId: string): Promise<void> {
  return apiSend(entryPath(bookId, clientId), { method: 'DELETE' }, `${ERR}.trash`)
}

export function restoreJournalEntry(bookId: number, clientId: string): Promise<BookJournalEntry> {
  return apiJson<BookJournalEntry>(`${entryPath(bookId, clientId)}/restore`, { method: 'POST' }, `${ERR}.restore`)
}

export function purgeJournalEntry(bookId: number, clientId: string): Promise<void> {
  return apiSend(`${entryPath(bookId, clientId)}/permanent`, { method: 'DELETE' }, `${ERR}.purge`)
}
