import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { toast } from 'vue-sonner'
import {
  NATIVE_DOWNLOAD_CHUNK_BYTES,
  downloadRequestFor,
  installNativeDownloads,
  saveBlobNatively,
  type NativeDownloadsPlugin,
} from '../nativeDownloads'

vi.mock('vue-sonner', () => ({ toast: { error: vi.fn<(message: string) => void>(), success: vi.fn<(message: string) => void>() } }))

type MockPlugin = { [K in keyof NativeDownloadsPlugin]: Mock<NativeDownloadsPlugin[K]> }

function installShell(): MockPlugin {
  const plugin: MockPlugin = {
    begin: vi.fn<NativeDownloadsPlugin['begin']>().mockResolvedValue({ id: 'd1' }),
    append: vi.fn<NativeDownloadsPlugin['append']>().mockResolvedValue(undefined),
    finish: vi.fn<NativeDownloadsPlugin['finish']>().mockResolvedValue({ filename: 'saved.json' }),
    cancel: vi.fn<NativeDownloadsPlugin['cancel']>().mockResolvedValue(undefined),
    enqueue: vi.fn<NativeDownloadsPlugin['enqueue']>().mockResolvedValue(undefined),
  }
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { BookOrbitDownloads: plugin } }
  return plugin
}

function anchor(href: string, download?: string): HTMLAnchorElement {
  const link = document.createElement('a')
  link.href = href
  if (download !== undefined) link.download = download
  return link
}

function decoded(plugin: MockPlugin): string {
  return plugin.append.mock.calls.map(([options]) => atob((options as { data: string }).data)).join('')
}

async function settle() {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0))
}

let undo: (() => void) | null = null

beforeEach(() => {
  vi.mocked(toast.error).mockClear()
})

afterEach(() => {
  undo?.()
  undo = null
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('downloadRequestFor', () => {
  it('takes blob and data links with or without a name', () => {
    expect(downloadRequestFor(anchor('blob:https://books.example.com/1', 'notes.md'))).toEqual({
      url: 'blob:https://books.example.com/1',
      filename: 'notes.md',
    })
    expect(downloadRequestFor(anchor('data:text/plain,hi'))).toEqual({ url: 'data:text/plain,hi', filename: undefined })
  })

  it('takes a named http link and leaves an unnamed one to the WebView', () => {
    expect(downloadRequestFor(anchor('https://books.example.com/template.csv', 'template.csv'))).toEqual({
      url: 'https://books.example.com/template.csv',
      filename: 'template.csv',
    })
    expect(downloadRequestFor(anchor('https://books.example.com/api/v1/books/files/1/download'))).toBeNull()
    expect(downloadRequestFor(anchor('https://books.example.com/api/v1/books/files/1/download', ''))).toBeNull()
  })
})

describe('saveBlobNatively', () => {
  it('sends the blob in base64 chunks and finishes the file', async () => {
    const plugin = installShell()
    const text = 'a'.repeat(NATIVE_DOWNLOAD_CHUNK_BYTES) + 'tail'
    const saved = await saveBlobNatively(new Blob([text], { type: 'text/plain' }), 'notes.txt')
    expect(plugin.begin).toHaveBeenCalledWith({ filename: 'notes.txt', mimeType: 'text/plain' })
    expect(plugin.append).toHaveBeenCalledTimes(2)
    expect(decoded(plugin)).toBe(text)
    expect(plugin.finish).toHaveBeenCalledWith({ id: 'd1' })
    expect(saved).toBe('saved.json')
  })

  it('cancels the file when a chunk fails', async () => {
    const plugin = installShell()
    plugin.append.mockRejectedValueOnce(new Error('disk full'))
    await expect(saveBlobNatively(new Blob(['x']), 'x.txt')).rejects.toThrow('disk full')
    expect(plugin.cancel).toHaveBeenCalledWith({ id: 'd1' })
    expect(plugin.finish).not.toHaveBeenCalled()
  })

  it('refuses outside the shell', async () => {
    await expect(saveBlobNatively(new Blob(['x']))).rejects.toThrow('Native downloads are not available')
  })
})

describe('installNativeDownloads', () => {
  it('changes nothing in a browser', () => {
    const before = HTMLAnchorElement.prototype.click
    undo = installNativeDownloads()
    expect(HTMLAnchorElement.prototype.click).toBe(before)
    expect(window.__bookorbitppDownloads).toBeUndefined()
  })

  it('saves a detached blob link and reads it before the caller revokes it', async () => {
    const plugin = installShell()
    const blob = new Blob(['{"a":1}'], { type: 'application/json' })
    const fetchMock = vi
      .fn<(input: string) => Promise<{ ok: boolean; blob: () => Promise<Blob> }>>()
      .mockResolvedValue({ ok: true, blob: () => Promise.resolve(blob) })
    vi.stubGlobal('fetch', fetchMock)
    const navigate = vi.spyOn(HTMLElement.prototype, 'click')
    undo = installNativeDownloads()

    anchor('blob:https://books.example.com/2', 'export.json').click()
    expect(fetchMock).toHaveBeenCalledWith('blob:https://books.example.com/2')
    await settle()

    expect(navigate).not.toHaveBeenCalled()
    expect(plugin.begin).toHaveBeenCalledWith({ filename: 'export.json', mimeType: 'application/json' })
    expect(decoded(plugin)).toBe('{"a":1}')
    expect(plugin.finish).toHaveBeenCalled()
  })

  it('lets an unnamed http link navigate so the WebView hands it over with its headers', () => {
    const plugin = installShell()
    const navigate = vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(() => undefined)
    undo = installNativeDownloads()
    anchor('https://books.example.com/api/v1/books/files/1/download').click()
    expect(navigate).toHaveBeenCalledOnce()
    expect(plugin.enqueue).not.toHaveBeenCalled()
  })

  it('queues a tapped named link with the system downloader', async () => {
    const plugin = installShell()
    undo = installNativeDownloads()
    const link = anchor('https://books.example.com/files/guide.pdf', 'guide.pdf')
    document.body.append(link)
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    link.dispatchEvent(event)
    link.remove()
    await settle()
    expect(event.defaultPrevented).toBe(true)
    expect(plugin.enqueue).toHaveBeenCalledWith({ url: 'https://books.example.com/files/guide.pdf', filename: 'guide.pdf' })
  })

  it('reports a blob it could not read', async () => {
    installShell()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('revoked')))
    undo = installNativeDownloads()
    window.__bookorbitppDownloads?.saveUrl('blob:https://books.example.com/gone')
    await settle()
    expect(toast.error).toHaveBeenCalledOnce()
  })

  it('restores the page when undone', () => {
    installShell()
    const before = HTMLAnchorElement.prototype.click
    const remove = installNativeDownloads()
    expect(HTMLAnchorElement.prototype.click).not.toBe(before)
    remove()
    expect(HTMLAnchorElement.prototype.click).toBe(before)
    expect(window.__bookorbitppDownloads).toBeUndefined()
  })
})
