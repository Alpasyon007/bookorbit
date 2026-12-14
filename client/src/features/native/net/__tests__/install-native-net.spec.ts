import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { STASH_CHUNK_BYTES, STASH_HEADER, type BookOrbitHttpPlugin, type UploadProgressEvent } from '../body-stash'
import { installNativeNet } from '../install-native-net'
import { encodeMultipart, escapeName } from '../multipart'

type Plugin = Required<BookOrbitHttpPlugin>
type MockPlugin = { [K in keyof Plugin]: Mock<Plugin[K]> }

interface Shell {
  plugin: MockPlugin
  fetchMock: Mock<typeof fetch>
  emitProgress: (event: UploadProgressEvent) => void
}

class FakeXhr extends EventTarget {
  static instances: FakeXhr[] = []
  upload = new EventTarget()
  opened: unknown[] = []
  headers: Array<[string, string]> = []
  sent: unknown[] | null = null
  aborted = false
  status = 0
  private state = 0

  constructor() {
    super()
    FakeXhr.instances.push(this)
  }

  get readyState(): number {
    return this.state
  }

  open(...args: unknown[]) {
    this.opened = args
    this.state = 1
  }

  setRequestHeader(name: string, value: string) {
    this.headers.push([name, value])
  }

  send(...args: unknown[]) {
    this.sent = args
  }

  abort() {
    this.aborted = true
  }

  respond(status: number) {
    this.status = status
    this.state = 2
    this.dispatchEvent(new Event('readystatechange'))
    this.state = 4
    this.dispatchEvent(new Event('readystatechange'))
    this.dispatchEvent(new ProgressEvent('load'))
    this.dispatchEvent(new ProgressEvent('loadend'))
  }

  header(name: string): string | undefined {
    return this.headers.find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1]
  }
}

const originalFetch = window.fetch
const originalXhr = window.XMLHttpRequest
let undo: () => void = () => undefined

function installShell(): Shell {
  let listener: ((event: UploadProgressEvent) => void) | undefined
  const appended = new Map<string, number>()
  const plugin: MockPlugin = {
    stash: vi.fn<Plugin['stash']>().mockResolvedValue({ id: 's1' }),
    stashBegin: vi.fn<Plugin['stashBegin']>().mockResolvedValue({ id: 'big1' }),
    stashAppend: vi.fn<Plugin['stashAppend']>().mockImplementation(async ({ id, data }) => {
      appended.set(id, (appended.get(id) ?? 0) + atob(data).length)
    }),
    stashEnd: vi.fn<Plugin['stashEnd']>().mockImplementation(async ({ id }) => ({ bytes: appended.get(id) ?? 0 })),
    stashDrop: vi.fn<Plugin['stashDrop']>().mockResolvedValue(undefined),
    addListener: vi.fn<Plugin['addListener']>().mockImplementation(async (_event, callback) => {
      listener = callback
      return { remove: vi.fn<() => void>() }
    }),
  }
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => new Response('ok'))
  window.fetch = fetchMock
  window.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { BookOrbitHttp: plugin } }
  undo = installNativeNet()
  return { plugin, fetchMock, emitProgress: (event) => listener?.(event) }
}

async function settle() {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setTimeout(resolve, 0))
}

function bytesOf(base64: string): number[] {
  return Array.from(atob(base64), (char) => char.charCodeAt(0))
}

function textOf(base64: string): string {
  return new TextDecoder().decode(new Uint8Array(bytesOf(base64)))
}

function appendedBytes(plugin: MockPlugin): number[] {
  return plugin.stashAppend.mock.calls.flatMap(([options]) => bytesOf(options.data))
}

function sentInit(shell: Shell, call = 0): RequestInit {
  return shell.fetchMock.mock.calls[call]?.[1] ?? {}
}

function record(target: EventTarget, types: string[]): Array<{ type: string; loaded: number; total: number }> {
  const seen: Array<{ type: string; loaded: number; total: number }> = []
  for (const type of types) {
    target.addEventListener(type, (event) => {
      const progress = event as ProgressEvent
      seen.push({ type, loaded: progress.loaded ?? 0, total: progress.total ?? 0 })
    })
  }
  return seen
}

beforeEach(() => {
  FakeXhr.instances = []
})

afterEach(() => {
  undo()
  undo = () => undefined
  window.fetch = originalFetch
  window.XMLHttpRequest = originalXhr
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
  delete (navigator as { sendBeacon?: unknown }).sendBeacon
  vi.restoreAllMocks()
})

describe('installNativeNet', () => {
  it('does nothing outside the app or without the plugin', () => {
    const fetchMock = vi.fn<typeof fetch>()
    window.fetch = fetchMock
    expect(installNativeNet()).toBeTypeOf('function')
    expect(window.fetch).toBe(fetchMock)

    ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: {} }
    installNativeNet()
    expect(window.fetch).toBe(fetchMock)
  })

  it('restores everything it patched', () => {
    installShell()
    const patched = window.fetch
    undo()
    undo = () => undefined
    expect(window.fetch).not.toBe(patched)
    expect(FakeXhr.prototype.send.name).toBe('send')
  })
})

describe('fetch', () => {
  it('stashes a small JSON body and sends the request without it', async () => {
    const shell = installShell()

    const response = await window.fetch('/api/v1/books/1', { method: 'patch', headers: { 'Content-Type': 'application/json' }, body: '{"a":1}' })

    expect(await response.text()).toBe('ok')
    expect(shell.plugin.stash).toHaveBeenCalledWith({ data: '{"a":1}', encoding: 'utf8' })
    expect(shell.fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/books/1')
    const init = sentInit(shell)
    const headers = new Headers(init.headers)
    expect(init.method).toBe('PATCH')
    expect(init.body).toBeUndefined()
    expect(headers.get(STASH_HEADER)).toBe('s1')
    expect(headers.get('Content-Type')).toBe('application/json')
  })

  it('leaves reads, other origins, other paths and empty bodies alone', async () => {
    const shell = installShell()
    const calls: Array<[RequestInfo | URL, RequestInit | undefined]> = [
      ['/api/v1/books', { method: 'GET' }],
      ['/api/v1/books', { method: 'HEAD' }],
      ['https://other.example/api/v1/x', { method: 'POST', body: 'x' }],
      ['/assets/x.json', { method: 'POST', body: 'x' }],
      ['/api/v1/auth/refresh', { method: 'POST' }],
    ]

    for (const [input, init] of calls) await window.fetch(input, init)

    expect(shell.plugin.stash).not.toHaveBeenCalled()
    expect(shell.fetchMock.mock.calls).toEqual(calls)
  })

  it('gives strings and form parameters the type a browser would', async () => {
    const shell = installShell()

    await window.fetch('/api/v1/a', { method: 'POST', body: 'plain' })
    await window.fetch('/api/v1/b', { method: 'POST', body: new URLSearchParams({ q: 'a b', n: '1' }) })

    expect(new Headers(sentInit(shell, 0).headers).get('Content-Type')).toBe('text/plain;charset=UTF-8')
    expect(new Headers(sentInit(shell, 1).headers).get('Content-Type')).toBe('application/x-www-form-urlencoded;charset=UTF-8')
    expect(shell.plugin.stash.mock.calls[1]?.[0]).toEqual({ data: 'q=a+b&n=1', encoding: 'utf8' })
  })

  it('encodes FormData as multipart with its boundary', async () => {
    const shell = installShell()
    const form = new FormData()
    form.append('title', 'Dune')
    form.append('file', new File(['hello'], 'a "b".txt', { type: 'text/plain' }))

    await window.fetch('/api/v1/upload', { method: 'POST', body: form })

    const contentType = new Headers(sentInit(shell).headers).get('Content-Type') ?? ''
    const boundary = contentType.replace('multipart/form-data; boundary=', '')
    expect(contentType.startsWith('multipart/form-data; boundary=----BookOrbitPPFormBoundary')).toBe(true)
    const { data, encoding } = shell.plugin.stash.mock.calls[0]![0]
    expect(encoding).toBe('base64')
    expect(textOf(data)).toBe(
      `--${boundary}\r\nContent-Disposition: form-data; name="title"\r\n\r\nDune\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a %22b%22.txt"\r\nContent-Type: text/plain\r\n\r\nhello\r\n` +
        `--${boundary}--\r\n`,
    )
  })

  it('hands a large body over in chunks', async () => {
    const shell = installShell()
    const content = new Uint8Array(STASH_CHUNK_BYTES * 2 + 1000).map((_, i) => i % 251)

    await window.fetch('/api/v1/upload', { method: 'PUT', body: new Blob([content], { type: 'application/epub+zip' }) })

    expect(shell.plugin.stash).not.toHaveBeenCalled()
    expect(shell.plugin.stashAppend).toHaveBeenCalledTimes(3)
    expect(appendedBytes(shell.plugin)).toEqual(Array.from(content))
    expect(shell.plugin.stashEnd).toHaveBeenCalledWith({ id: 'big1' })
    expect(new Headers(sentInit(shell).headers).get('Content-Type')).toBe('application/epub+zip')
    expect(new Headers(sentInit(shell).headers).get(STASH_HEADER)).toBe('big1')
  })

  it('reads typed array views, array buffers and streams', async () => {
    const shell = installShell()
    const backing = new Uint8Array([9, 1, 2, 3, 9])
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([7, 8]))
        controller.enqueue(new Uint8Array([9]))
        controller.close()
      },
    })

    await window.fetch('/api/v1/a', { method: 'POST', body: backing.subarray(1, 4) })
    await window.fetch('/api/v1/b', { method: 'POST', body: new Uint8Array([4, 5]).buffer })
    await window.fetch('/api/v1/c', { method: 'POST', body: stream, duplex: 'half' } as RequestInit)

    expect(shell.plugin.stash.mock.calls.map(([options]) => bytesOf(options.data))).toEqual([
      [1, 2, 3],
      [4, 5],
      [7, 8, 9],
    ])
    expect(new Headers(sentInit(shell).headers).has('Content-Type')).toBe(false)
  })

  it('takes the body, method and headers of a Request', async () => {
    const shell = installShell()
    const request = new Request(`${window.location.origin}/api/v1/x`, { method: 'POST', body: 'hi', headers: { 'X-Extra': '1' } })

    await window.fetch(request)

    expect(bytesOf(shell.plugin.stash.mock.calls[0]![0].data)).toEqual([104, 105])
    expect(shell.fetchMock.mock.calls[0]?.[0]).toBe(request.url)
    const init = sentInit(shell)
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('X-Extra')).toBe('1')
    expect(new Headers(init.headers).get(STASH_HEADER)).toBe('s1')
  })

  it('stops and drops the stash when aborted while handing over', async () => {
    const shell = installShell()
    const controller = new AbortController()
    shell.plugin.stashAppend.mockImplementation(async () => controller.abort())

    const sending = window.fetch('/api/v1/upload', {
      method: 'POST',
      body: new Blob([new Uint8Array(STASH_CHUNK_BYTES * 3)]),
      signal: controller.signal,
    })

    await expect(sending).rejects.toMatchObject({ name: 'AbortError' })
    expect(shell.plugin.stashAppend).toHaveBeenCalledTimes(1)
    expect(shell.plugin.stashDrop).toHaveBeenCalledWith({ id: 'big1' })
    expect(shell.fetchMock).not.toHaveBeenCalled()
  })

  it('drops the stash when the request itself fails', async () => {
    const shell = installShell()
    shell.fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await expect(window.fetch('/api/v1/x', { method: 'POST', body: 'x' })).rejects.toThrow('Failed to fetch')
    expect(shell.plugin.stashDrop).toHaveBeenCalledWith({ id: 's1' })
  })
})

describe('XMLHttpRequest', () => {
  it('sends after the stash, with the header and real upload events', async () => {
    const shell = installShell()
    const xhr = new XMLHttpRequest()
    const fake = xhr as unknown as FakeXhr
    const uploadEvents = record(xhr.upload, ['loadstart', 'progress', 'load', 'loadend'])
    const form = new FormData()
    form.append('chunk', new Blob(['abc']), 'part.bin')

    xhr.open('POST', '/api/v1/uploads/1/chunks')
    xhr.setRequestHeader('Authorization', 'Bearer t')
    xhr.send(form)
    expect(fake.sent).toBeNull()
    await settle()

    expect(fake.sent).toEqual([])
    expect(fake.header('Authorization')).toBe('Bearer t')
    expect(fake.header(STASH_HEADER)).toBe('s1')
    expect(fake.header('Content-Type')).toMatch(/^multipart\/form-data; boundary=/)
    expect(shell.plugin.stash).toHaveBeenCalledTimes(1)

    fake.respond(200)
    const total = uploadEvents[0]!.total
    expect(total).toBeGreaterThan(0)
    expect(uploadEvents.map((event) => event.type)).toEqual(['loadstart', 'progress', 'progress', 'load', 'loadend'])
    expect(uploadEvents.at(-1)).toEqual({ type: 'loadend', loaded: total, total })
  })

  it('keeps a Content-Type the caller set', async () => {
    installShell()
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', '/api/v1/x')
    xhr.setRequestHeader('Content-Type', 'application/json')
    xhr.send('{}')
    await settle()

    const types = (xhr as unknown as FakeXhr).headers.filter(([name]) => name.toLowerCase() === 'content-type')
    expect(types).toEqual([['Content-Type', 'application/json']])
  })

  it('turns native upload progress into upload events', async () => {
    const shell = installShell()
    const xhr = new XMLHttpRequest()
    const uploadEvents = record(xhr.upload, ['progress'])
    const size = STASH_CHUNK_BYTES + 10

    xhr.open('POST', '/api/v1/upload')
    xhr.send(new Blob([new Uint8Array(size)]))
    await settle()
    shell.emitProgress({ id: 'big1', sent: size / 2, total: size })
    shell.emitProgress({ stashId: 'other', sent: 1, total: 2 })

    const last = uploadEvents.at(-1)!
    expect(last.total).toBe(size)
    expect(last.loaded).toBeGreaterThan(Math.round(size * 0.2))
    expect(last.loaded).toBeLessThan(size)
  })

  it('aborts while stashing like a request that was sent', async () => {
    const shell = installShell()
    let finishStash: (value: { id: string }) => void = () => undefined
    shell.plugin.stash.mockImplementation(() => new Promise((resolve) => (finishStash = resolve)))
    const xhr = new XMLHttpRequest()
    const fake = xhr as unknown as FakeXhr
    const events = record(xhr, ['readystatechange', 'abort', 'loadend'])
    const uploadEvents = record(xhr.upload, ['abort', 'loadend'])
    const states: number[] = []
    xhr.addEventListener('readystatechange', () => states.push(xhr.readyState))

    xhr.open('POST', '/api/v1/x')
    xhr.send('body')
    await settle()
    xhr.abort()

    expect(events.map((event) => event.type)).toEqual(['readystatechange', 'abort', 'loadend'])
    expect(uploadEvents.map((event) => event.type)).toEqual(['abort', 'loadend'])
    expect(states).toEqual([4])
    expect(xhr.readyState).toBe(0)

    finishStash({ id: 'late' })
    await settle()
    expect(fake.sent).toBeNull()
    expect(shell.plugin.stashDrop).toHaveBeenCalledWith({ id: 'late' })

    xhr.open('GET', '/api/v1/x')
    expect(xhr.readyState).toBe(1)
  })

  it('reports a failed stash as a network error', async () => {
    const shell = installShell()
    shell.plugin.stash.mockRejectedValue(new Error('bridge gone'))
    const xhr = new XMLHttpRequest()
    const events = record(xhr, ['error', 'loadend'])

    xhr.open('POST', '/api/v1/x')
    xhr.send('body')
    await settle()

    expect(events.map((event) => event.type)).toEqual(['error', 'loadend'])
    expect(xhr.readyState).toBe(4)
    expect((xhr as unknown as FakeXhr).sent).toBeNull()
  })

  it('passes reads, synchronous requests and other origins straight through', () => {
    const shell = installShell()
    const requests: Array<[string, string, boolean | undefined, unknown]> = [
      ['GET', '/api/v1/x', undefined, null],
      ['POST', '/api/v1/x', false, 'sync'],
      ['POST', 'https://other.example/api/v1/x', undefined, 'x'],
    ]

    for (const [method, url, async, body] of requests) {
      const xhr = new XMLHttpRequest()
      if (async === undefined) xhr.open(method, url)
      else xhr.open(method, url, async)
      xhr.send(body as string | null)
      expect((xhr as unknown as FakeXhr).sent).toEqual([body])
    }
    expect(shell.plugin.stash).not.toHaveBeenCalled()
  })
})

describe('sendBeacon', () => {
  it('sends API beacons through the stash and answers at once', async () => {
    const beacon = vi.fn<Navigator['sendBeacon']>().mockReturnValue(true)
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, writable: true, value: beacon })
    const shell = installShell()

    expect(navigator.sendBeacon('/api/v1/books/files/1/sessions', new Blob(['{}'], { type: 'application/json' }))).toBe(true)
    expect(navigator.sendBeacon('https://other.example/log', 'x')).toBe(true)
    await settle()

    expect(beacon).toHaveBeenCalledTimes(1)
    const init = sentInit(shell)
    expect(init.keepalive).toBe(true)
    expect(new Headers(init.headers).get(STASH_HEADER)).toBe('s1')
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json')
  })
})

describe('encodeMultipart', () => {
  it('escapes names and defaults the part type', async () => {
    const form = new FormData()
    form.append('a\r\nb', new Blob(['x']))

    const { blob, contentType } = encodeMultipart(form, 'B')

    expect(contentType).toBe('multipart/form-data; boundary=B')
    expect(await blob.text()).toBe(
      '--B\r\nContent-Disposition: form-data; name="a%0D%0Ab"; filename="blob"\r\nContent-Type: application/octet-stream\r\n\r\nx\r\n--B--\r\n',
    )
    expect(escapeName('"q"\n')).toBe('%22q%22%0A')
  })
})
