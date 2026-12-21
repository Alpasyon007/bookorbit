import type { PutStoryGuideFixRequest, StoryGuideContentMissing, StoryGuideFix, StoryGuideFixesPage, StoryGuidePayloadV1 } from '@bookorbit/types'

import { api } from '@/lib/api'
import { apiError, jsonBody } from '@/lib/api-json'

/** Payload formats this client reads. */
export const STORY_GUIDE_READER_FORMATS = [1] as const

export type StoryGuideContentFetch =
  | { kind: 'fresh'; payload: StoryGuidePayloadV1; etag: string | null }
  | { kind: 'not-modified' }
  | { kind: 'missing'; reason: StoryGuideContentMissing['reason'] }

function contentBase(fileId: number): string {
  return `/api/v1/bookorbitpp/books/files/${fileId}/story-guide`
}

function isPayloadV1(body: unknown): body is StoryGuidePayloadV1 {
  if (!body || typeof body !== 'object') return false
  const { format, sections, entities, ties } = body as Record<string, unknown>
  return format === 1 && Array.isArray(sections) && Array.isArray(entities) && Array.isArray(ties)
}

function missingReason(body: unknown): StoryGuideContentMissing['reason'] {
  const reason = (body as { reason?: unknown } | null)?.reason
  return reason === 'format' ? 'format' : 'none'
}

/**
 * A book file's story guide with everyone's fixes applied. With `etag`, an unchanged guide answers
 * `not-modified`; the browser cache stays out of it, since a guide can be megabytes.
 */
export async function getStoryGuideContent(fileId: number, etag: string | null): Promise<StoryGuideContentFetch> {
  const response = await api(`${contentBase(fileId)}?format=${STORY_GUIDE_READER_FORMATS.join(',')}`, {
    cache: 'no-store',
    headers: etag ? { 'If-None-Match': etag } : undefined,
  })
  if (response.status === 304) return { kind: 'not-modified' }
  if (response.status === 404) {
    const body: unknown = await response.json().catch(() => null)
    return { kind: 'missing', reason: missingReason(body) }
  }
  if (!response.ok) throw await apiError(response, 'bookorbitpp.storyGuideReader.failed.load')
  const body: unknown = await response.json()
  if (!isPayloadV1(body)) return { kind: 'missing', reason: 'format' }
  return { kind: 'fresh', payload: body, etag: response.headers.get('ETag') }
}

/** Fixes changed after `since`, tombstones included. */
export async function listStoryGuideFixes(fileId: number, since: string): Promise<StoryGuideFixesPage> {
  const query = since ? `?since=${encodeURIComponent(since)}` : ''
  const response = await api(`${contentBase(fileId)}/fixes${query}`, { cache: 'no-store' })
  if (!response.ok) throw await apiError(response, 'bookorbitpp.storyGuideReader.failed.fixes')
  return (await response.json()) as StoryGuideFixesPage
}

/** Upserts a fix for everyone who reads this text; a delete is a write with `deleted: true`. */
export async function putStoryGuideFix(fileId: number, id: string, request: PutStoryGuideFixRequest): Promise<StoryGuideFix> {
  const response = await api(`${contentBase(fileId)}/fixes/${encodeURIComponent(id)}`, jsonBody('PUT', request))
  if (!response.ok) throw await apiError(response, 'bookorbitpp.storyGuideReader.failed.fix')
  return (await response.json()) as StoryGuideFix
}
