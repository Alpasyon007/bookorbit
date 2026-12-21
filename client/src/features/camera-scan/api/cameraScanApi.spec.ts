import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NetworkError } from '@/lib/api'
import { PhotoUnreadableError } from '../lib/photo'
import { failureOf, fetchPhotoScansEnabled, locateText, ScanError, scanFailureOf, visionScan, visualMatch } from './cameraScanApi'

const state = vi.hoisted(() => ({ api: vi.fn<(input: string, init?: RequestInit) => Promise<Response>>() }))

vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: state.api }))

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(() => {
  state.api.mockReset()
})

describe('failureOf', () => {
  it.each([
    ['VISION_SCAN_OFF', 403, 'photoScansOff'],
    ['VISION_SCAN_BUDGET', 403, 'budget'],
    ['VISION_SCAN_TIMEOUT', 504, 'timeout'],
    ['VISION_SCAN_REFUSED', 422, 'refused'],
    ['VISION_SCAN_IMAGE_INVALID', 400, 'photoInvalid'],
    ['VISION_SCAN_SOMETHING_NEW', 502, 'provider'],
  ])('reads %s from a vision scan', async (errorCode, status, failure) => {
    expect(await failureOf(json(status, { errorCode }), 'vision-scan')).toBe(failure)
  })

  it('reads a server without the BookOrbit++ scan routes as routes closed', async () => {
    expect(await failureOf(new Response('', { status: 404 }), 'match')).toBe('routesClosed')
    expect(await failureOf(new Response('', { status: 404 }), 'vision-scan')).toBe('routesClosed')
    expect(await failureOf(new Response('', { status: 404 }), 'locate-text')).toBe('fileUnavailable')
  })

  it('reads throttling and an oversized body from the status alone', async () => {
    expect(await failureOf(new Response('', { status: 429 }), 'vision-scan')).toBe('throttled')
    expect(await failureOf(new Response('', { status: 413 }), 'vision-scan')).toBe('photoInvalid')
  })

  it('tells a non-EPUB file from an unreadable one when locating text', async () => {
    expect(await failureOf(json(400, { message: 'Page text can only be located in EPUB files' }), 'locate-text')).toBe('notEpub')
    expect(await failureOf(json(404, { message: 'The book file could not be read' }), 'locate-text')).toBe('fileUnavailable')
  })
})

describe('scanFailureOf', () => {
  it('stays quiet about a cancelled request', () => {
    expect(scanFailureOf(new DOMException('aborted', 'AbortError'))).toBeNull()
  })

  it('maps known errors', () => {
    expect(scanFailureOf(new ScanError('budget'))).toBe('budget')
    expect(scanFailureOf(new PhotoUnreadableError())).toBe('photoInvalid')
    expect(scanFailureOf(new NetworkError('Failed to fetch'))).toBe('network')
    expect(scanFailureOf(new Error('boom'))).toBe('unknown')
  })
})

describe('requests', () => {
  it('posts a vision scan as JSON', async () => {
    state.api.mockResolvedValue(json(200, { kind: 'shelf', books: [] }))
    await expect(visionScan({ kind: 'shelf', image: 'AAAA' })).resolves.toEqual({ kind: 'shelf', books: [] })
    const [path, init] = state.api.mock.calls[0]!
    expect(path).toBe('/api/v1/bookorbitpp/scan/vision')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({ kind: 'shelf', image: 'AAAA' })
  })

  it('posts an ISBN-only visual match', async () => {
    state.api.mockResolvedValue(json(200, { matches: [], author: null }))
    await visualMatch({ lines: [], isbn: '9780306406157' })
    expect(state.api.mock.calls[0]![0]).toBe('/api/v1/bookorbitpp/scan/match')
  })

  it('throws a scan error with the failure for a refused locate', async () => {
    state.api.mockResolvedValue(json(400, {}))
    await expect(locateText(12, { text: 'It was a dark night' })).rejects.toMatchObject({ failure: 'notEpub' })
    expect(state.api.mock.calls[0]![0]).toBe('/api/v1/bookorbitpp/scan/files/12/locate-text')
  })

  it('reads photo scans as off when app-info does not carry them', async () => {
    state.api.mockResolvedValue(json(200, { version: '1', updateAvailable: false, latestVersion: null, maxUploadSizeMb: 1 }))
    await expect(fetchPhotoScansEnabled()).resolves.toBe(false)
    state.api.mockResolvedValue(json(200, { visionScan: { enabled: true } }))
    await expect(fetchPhotoScansEnabled()).resolves.toBe(true)
  })
})
