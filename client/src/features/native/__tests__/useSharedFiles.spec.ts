import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseSharedFiles, sharedFileProblem, sharedFileUrl, useSharedFiles, type SharedFile } from '../useSharedFiles'

const EPUB: SharedFile = { id: 'f1', uri: 'content://docs/epub', name: 'Dune.epub', mimeType: 'application/epub+zip', size: 1200 }
const ZIP: SharedFile = { id: 'f2', uri: 'content://docs/zip', name: 'photos.zip', mimeType: 'application/zip', size: 10 }

function installShell(plugin: Record<string, unknown>) {
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = {
    isNativePlatform: () => true,
    convertFileSrc: (path: string) => `https://books.example.com/_capacitor_content_${path.slice('content:/'.length)}`,
    Plugins: { BookOrbitSharedFiles: plugin },
  }
}

function shellPlugin(pending: unknown[] = []) {
  let listener: ((event: { files?: unknown }) => void) | undefined
  const remove = vi.fn<() => void>()
  const plugin = {
    addListener: vi.fn<(event: string, callback: (event: { files?: unknown }) => void) => { remove: () => void }>((_event, callback) => {
      listener = callback
      return { remove }
    }),
    getPending: vi.fn<() => Promise<{ files?: unknown }>>().mockResolvedValue({ files: pending }),
    release: vi.fn<(options: { ids?: string[] }) => Promise<void>>().mockResolvedValue(undefined),
  }
  return { plugin, remove, emit: (files: unknown[]) => listener?.({ files }) }
}

afterEach(() => {
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
  vi.unstubAllGlobals()
})

describe('shared file helpers', () => {
  it('keeps only well-formed entries', () => {
    expect(parseSharedFiles([EPUB, { id: 1 }, null, { id: 'x', uri: 'content://a', name: 'a.pdf', size: -1 }])).toEqual([
      EPUB,
      { id: 'x', uri: 'content://a', name: 'a.pdf', mimeType: 'application/octet-stream' },
    ])
    expect(parseSharedFiles('nope')).toEqual([])
  })

  it('flags unsupported formats and files over the server limit', () => {
    expect(sharedFileProblem(EPUB, 2000)).toBeNull()
    expect(sharedFileProblem(EPUB, 1000)).toBe('tooLarge')
    expect(sharedFileProblem(ZIP, 2000)).toBe('unsupported')
    expect(sharedFileProblem({ ...EPUB, size: undefined }, 1)).toBeNull()
  })

  it('reads through the shell content route', () => {
    installShell({})
    expect(sharedFileUrl(EPUB)).toBe('https://books.example.com/_capacitor_content_/docs/epub')
  })
})

describe('useSharedFiles', () => {
  it('stays empty in a browser', async () => {
    const shared = useSharedFiles()
    await shared.start()
    expect(shared.files.value).toEqual([])
  })

  it('collects files that arrived before the page and after, once each', async () => {
    const { plugin, emit, remove } = shellPlugin([EPUB])
    installShell(plugin)
    const shared = useSharedFiles()
    await shared.start()
    expect(shared.files.value).toEqual([EPUB])

    emit([EPUB, ZIP])
    expect(shared.files.value.map((file) => file.id)).toEqual(['f1', 'f2'])

    shared.stop()
    expect(remove).toHaveBeenCalledOnce()
  })

  it('turns a shared file into a File for the upload flow', async () => {
    const { plugin } = shellPlugin()
    installShell(plugin)
    const fetchMock = vi
      .fn<(input: string) => Promise<{ ok: boolean; blob: () => Promise<Blob> }>>()
      .mockResolvedValue({ ok: true, blob: () => Promise.resolve(new Blob(['epub'])) })
    vi.stubGlobal('fetch', fetchMock)

    const file = await useSharedFiles().readFile(EPUB)

    expect(fetchMock).toHaveBeenCalledWith('https://books.example.com/_capacitor_content_/docs/epub')
    expect(file.name).toBe('Dune.epub')
    expect(file.type).toBe('application/epub+zip')
    expect(file.size).toBe(4)
  })

  it('reports files it could not read and keeps going', async () => {
    const { plugin } = shellPlugin()
    installShell(plugin)
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 404 })
        .mockResolvedValueOnce({ ok: true, blob: () => Promise.resolve(new Blob(['pdf'])) }),
    )
    const pdf: SharedFile = { ...EPUB, id: 'f3', uri: 'content://docs/pdf', name: 'a.pdf' }

    const { ready, failed } = await useSharedFiles().readAll([EPUB, pdf])

    expect(failed).toEqual([EPUB])
    expect(ready.map((file) => file.name)).toEqual(['a.pdf'])
  })

  it('forgets released files here and in the shell', async () => {
    const { plugin } = shellPlugin([EPUB, ZIP])
    installShell(plugin)
    const shared = useSharedFiles()
    await shared.start()

    await shared.release(['f2'])
    expect(shared.files.value).toEqual([EPUB])
    expect(plugin.release).toHaveBeenLastCalledWith({ ids: ['f2'] })

    await shared.release()
    expect(shared.files.value).toEqual([])
    expect(plugin.release).toHaveBeenLastCalledWith({ ids: ['f1'] })
  })
})
