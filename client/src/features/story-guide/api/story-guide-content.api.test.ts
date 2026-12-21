import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => vi.fn<(url: string, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api, NetworkError: class NetworkError extends Error {} }))

import { getStoryGuideContent, listStoryGuideFixes, putStoryGuideFix } from './story-guide-content.api'
import { listStoryEdits, putStoryEdit } from './story-edits.api'

function answer(body: unknown, status = 200, headers: Record<string, string> = {}) {
  api.mockResolvedValueOnce(
    new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } }),
  )
}

const payload = { format: 1, sections: [], entities: [], ties: [] }

describe('story guide content', () => {
  beforeEach(() => {
    api.mockReset()
  })

  it('asks for format 1 with the held ETag and reads a fresh guide', async () => {
    answer(payload, 200, { ETag: '"abc.f1"' })
    await expect(getStoryGuideContent(70, '"old"')).resolves.toEqual({ kind: 'fresh', payload, etag: '"abc.f1"' })
    const [url, init] = api.mock.calls[0]!
    expect(url).toBe('/api/v1/bookorbitpp/books/files/70/story-guide?format=1')
    expect(init).toMatchObject({ cache: 'no-store', headers: { 'If-None-Match': '"old"' } })
  })

  it('answers not-modified, and why a guide is missing', async () => {
    answer(null, 304)
    await expect(getStoryGuideContent(70, '"tag"')).resolves.toEqual({ kind: 'not-modified' })
    answer({ reason: 'format' }, 404)
    await expect(getStoryGuideContent(70, null)).resolves.toEqual({ kind: 'missing', reason: 'format' })
    answer({ message: 'gone' }, 404)
    await expect(getStoryGuideContent(70, null)).resolves.toEqual({ kind: 'missing', reason: 'none' })
    answer({ format: 2, entities: [] })
    await expect(getStoryGuideContent(70, null)).resolves.toEqual({ kind: 'missing', reason: 'format' })
  })

  it('throws a readable error for anything else', async () => {
    answer({ message: 'broken' }, 500)
    await expect(getStoryGuideContent(70, null)).rejects.toMatchObject({ status: 500 })
  })

  it('lists fixes from a cursor and writes one by id', async () => {
    answer({ fixes: [], cursor: '9', hasMore: false, orphans: [], rematched: {} })
    await listStoryGuideFixes(70, '4')
    expect(api.mock.calls[0]![0]).toBe('/api/v1/bookorbitpp/books/files/70/story-guide/fixes?since=4')
    answer({ fixes: [], cursor: '0', hasMore: false, orphans: [], rematched: {} })
    await listStoryGuideFixes(70, '')
    expect(api.mock.calls[1]![0]).toBe('/api/v1/bookorbitpp/books/files/70/story-guide/fixes')

    const request = {
      kind: 'hide' as const,
      target: { key: 'holmes', names: ['holmes'] },
      data: {},
      from: null,
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    answer({ id: 'f1', ...request, deleted: false })
    await expect(putStoryGuideFix(70, 'f1', request)).resolves.toMatchObject({ id: 'f1' })
    const [url, init] = api.mock.calls[2]!
    expect(url).toBe('/api/v1/bookorbitpp/books/files/70/story-guide/fixes/f1')
    expect(init).toMatchObject({ method: 'PUT' })
    expect(JSON.parse(init!.body as string)).toEqual(request)

    answer({ message: 'no' }, 403)
    await expect(putStoryGuideFix(70, 'f1', request)).rejects.toMatchObject({ status: 403 })
  })
})

describe('story edits', () => {
  beforeEach(() => {
    api.mockReset()
  })

  it('lists and writes a reader’s edits for a book', async () => {
    answer({ edits: [], cursor: '3', hasMore: false })
    await expect(listStoryEdits(7, '2')).resolves.toEqual({ edits: [], cursor: '3', hasMore: false })
    expect(api.mock.calls[0]![0]).toBe('/api/v1/bookorbitpp/books/7/story-edits?since=2')

    const request = { kind: 'note', data: { text: 'x' }, position: 0.4, updatedAt: '2026-01-01T00:00:00.000Z', deleted: false }
    answer({ id: 'e1', ...request })
    await putStoryEdit(7, 'e1', request)
    expect(api.mock.calls[1]![0]).toBe('/api/v1/bookorbitpp/books/7/story-edits/e1')
    expect(JSON.parse(api.mock.calls[1]![1]!.body as string)).toEqual(request)

    answer({ message: 'nope' }, 401)
    await expect(listStoryEdits(7, '')).rejects.toMatchObject({ status: 401 })
  })
})
