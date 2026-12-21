import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReadingHelpRequest } from '@bookorbit/types'

const apiMock = vi.hoisted(() => vi.fn<(input: string, init: { method: string; body: string }) => Promise<Response>>())
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), api: apiMock }))

import { NetworkError } from '@/lib/api'
import { fetchReadingHelpInfo, isAbortError, ReadingHelpError, streamReadingHelp } from './reading-help.api'

const request: ReadingHelpRequest = { kind: 'term', fileId: 7, language: 'en', term: 'Anna', scope: 'book', passages: ['Anna smiled.'] }

function sse(events: unknown[]): Response {
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(': keep-alive\n\n'))
      for (const event of events) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      controller.close()
    },
  })
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

async function rejection(promise: Promise<unknown>): Promise<ReadingHelpError> {
  try {
    await promise
  } catch (error) {
    return error as ReadingHelpError
  }
  throw new Error('expected a rejection')
}

beforeEach(() => {
  apiMock.mockReset()
})

describe('streamReadingHelp', () => {
  it('posts the request and streams deltas until done', async () => {
    apiMock.mockResolvedValue(
      sse([
        { type: 'delta', text: 'Anna is ' },
        { type: 'delta', text: 'a baker.' },
        { type: 'done', text: 'Anna is a baker.', cached: false, careful: false },
      ]),
    )
    const deltas: string[] = []
    const answer = await streamReadingHelp(request, { onDelta: (text) => deltas.push(text) })

    expect(answer).toEqual({ text: 'Anna is a baker.', cached: false, careful: false })
    expect(deltas).toEqual(['Anna is ', 'a baker.'])
    const [url, init] = apiMock.mock.calls[0]!
    expect(url).toBe('/api/v1/bookorbitpp/reading-help')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual(request)
  })

  it('ignores event types it does not know', async () => {
    apiMock.mockResolvedValue(
      sse([
        { type: 'usage', tokens: 3 },
        { type: 'done', text: 'Hi.', cached: true, careful: true },
      ]),
    )
    expect(await streamReadingHelp(request)).toEqual({ text: 'Hi.', cached: true, careful: true })
  })

  it('rejects with the code of an error event', async () => {
    apiMock.mockResolvedValue(
      sse([
        { type: 'delta', text: 'An' },
        { type: 'error', errorCode: 'READING_HELP_TIMEOUT', message: 'slow' },
      ]),
    )
    expect((await rejection(streamReadingHelp(request))).code).toBe('READING_HELP_TIMEOUT')
  })

  it('reads an unknown error code as a provider failure', async () => {
    apiMock.mockResolvedValue(sse([{ type: 'error', errorCode: 'SOMETHING_NEW', message: 'x' }]))
    expect((await rejection(streamReadingHelp(request))).code).toBe('READING_HELP_PROVIDER')
  })

  it('rejects when the stream ends without an answer', async () => {
    apiMock.mockResolvedValue(sse([{ type: 'delta', text: 'An' }]))
    expect((await rejection(streamReadingHelp(request))).code).toBe('INCOMPLETE')
  })

  it.each([
    [403, { errorCode: 'READING_HELP_OFF', message: 'off' }, 'READING_HELP_OFF'],
    [429, { errorCode: 'READING_HELP_READER_CAP', message: 'cap' }, 'READING_HELP_READER_CAP'],
    [403, { errorCode: 'APP_ATTEST_REQUIRED', message: 'app' }, 'APP_ONLY'],
    [429, { message: 'ThrottlerException: Too Many Requests' }, 'RATE_LIMITED'],
    [404, { message: 'Not Found' }, 'UNAVAILABLE'],
    [500, { message: 'boom' }, 'READING_HELP_PROVIDER'],
  ])('maps a %i refusal to its code', async (status, body, code) => {
    apiMock.mockResolvedValue(json(status, body))
    const error = await rejection(streamReadingHelp(request))
    expect(error).toBeInstanceOf(ReadingHelpError)
    expect(error.code).toBe(code)
    expect(error.status).toBe(status)
  })

  it('reports an unreachable server as a network error', async () => {
    apiMock.mockRejectedValue(new NetworkError('Failed to fetch'))
    expect((await rejection(streamReadingHelp(request))).code).toBe('NETWORK')
  })

  it('rejects with an AbortError when cancelled', async () => {
    const controller = new AbortController()
    apiMock.mockImplementation(async () => {
      controller.abort()
      return sse([{ type: 'done', text: 'late', cached: false, careful: false }])
    })
    const error = await rejection(streamReadingHelp(request, { signal: controller.signal }))
    expect(isAbortError(error)).toBe(true)
  })
})

describe('fetchReadingHelpInfo', () => {
  it('reads readingHelp from app-info', async () => {
    apiMock.mockResolvedValue(json(200, { readingHelp: { enabled: true, careful: false, passageTokens: 6000 } }))
    expect(await fetchReadingHelpInfo()).toEqual({ supported: true, enabled: true, careful: false, passageTokens: 6000 })
  })

  it('reports a server without reading help as unsupported', async () => {
    apiMock.mockResolvedValue(json(200, { version: '3.12.0' }))
    expect(await fetchReadingHelpInfo()).toMatchObject({ supported: false, enabled: false })
  })
})
