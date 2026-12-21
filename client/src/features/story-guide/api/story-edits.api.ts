import type { PutStoryEditRequest, StoryEdit, StoryEditsPage } from '@bookorbit/types'

import { api } from '@/lib/api'
import { apiError, jsonBody } from '@/lib/api-json'

function base(bookId: number): string {
  return `/api/v1/bookorbitpp/books/${bookId}/story-edits`
}

/** This reader's story edits for a book changed after `since`, tombstones included. */
export async function listStoryEdits(bookId: number, since: string): Promise<StoryEditsPage> {
  const query = since ? `?since=${encodeURIComponent(since)}` : ''
  const response = await api(`${base(bookId)}${query}`, { cache: 'no-store' })
  if (!response.ok) throw await apiError(response, 'bookorbitpp.storyGuideReader.failed.edits')
  return (await response.json()) as StoryEditsPage
}

/** Upserts one edit; a delete is a write with `deleted: true`. */
export async function putStoryEdit(bookId: number, id: string, request: PutStoryEditRequest): Promise<StoryEdit> {
  const response = await api(`${base(bookId)}/${encodeURIComponent(id)}`, jsonBody('PUT', request))
  if (!response.ok) throw await apiError(response, 'bookorbitpp.storyGuideReader.failed.edit')
  return (await response.json()) as StoryEdit
}
