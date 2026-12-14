import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js'
import { createMemoryCache, setOfflineCacheForTests, writeCachedJson } from '../lib/offline-cache'
import { createMemoryBackend, setOfflineBackendForTests } from '../lib/offline-db'
import { getOfflineFileResponse, openOfflineEpub } from '../lib/offline-files'
import { saveDownloadRecord, type OfflineDownloadRecord } from '../lib/offline-records'
import { rememberOfflineUser } from '../lib/offline-user'

const USER = 7

function record(overrides: Partial<OfflineDownloadRecord> = {}): OfflineDownloadRecord {
  return {
    id: '5:9',
    userId: USER,
    bookId: 5,
    fileId: 9,
    format: 'epub',
    kind: 'ebook',
    title: 'Dune',
    authors: [],
    seriesName: null,
    coverUrl: null,
    pageSource: null,
    pageCount: null,
    urls: [],
    bytesDone: 1,
    bytesTotal: 1,
    itemsDone: 1,
    itemsTotal: 1,
    status: 'complete',
    failure: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

async function epubBytes(): Promise<ArrayBuffer> {
  const writer = new ZipWriter(new BlobWriter('application/epub+zip'), { useWebWorkers: false })
  await writer.add('mimetype', new TextReader('application/epub+zip'))
  await writer.add('OEBPS/Text/chapter one.xhtml', new TextReader('<html>one</html>'))
  return (await writer.close()).arrayBuffer()
}

let cache: ReturnType<typeof createMemoryCache>

describe('offline files', () => {
  beforeEach(() => {
    cache = createMemoryCache()
    setOfflineCacheForTests(cache)
    setOfflineBackendForTests(createMemoryBackend())
    rememberOfflineUser(USER)
  })

  afterEach(() => {
    setOfflineCacheForTests(undefined)
    rememberOfflineUser(null)
  })

  it('has nothing for a file that is not downloaded, or only half downloaded', async () => {
    await cache.put('/api/v1/books/files/9/serve', new Response('pdf'))
    expect(await getOfflineFileResponse(9)).toBeNull()

    await saveDownloadRecord(record({ status: 'downloading' }))
    expect(await getOfflineFileResponse(9)).toBeNull()
  })

  it('serves a downloaded file only to the user who downloaded it', async () => {
    await cache.put('/api/v1/books/files/9/serve', new Response('pdf'))
    await saveDownloadRecord(record({ userId: 99 }))
    expect(await getOfflineFileResponse(9)).toBeNull()

    await saveDownloadRecord(record())
    expect(await (await getOfflineFileResponse(9))!.text()).toBe('pdf')
  })

  it('answers the streaming reader from the downloaded EPUB', async () => {
    await saveDownloadRecord(record())
    await writeCachedJson('/api/v1/epub/5/info?fileId=9', { manifest: [] })
    await cache.put('/api/v1/books/files/9/serve', new Response(await epubBytes()))

    const source = await openOfflineEpub(5, 9)

    expect(source?.info).toEqual({ manifest: [] })
    const entry = await source!.fetchFile('/api/v1/epub/5/file/OEBPS/Text/chapter%20one.xhtml?fileId=9')
    expect(entry.status).toBe(200)
    expect(await entry.text()).toBe('<html>one</html>')
    expect((await source!.fetchFile('/api/v1/epub/5/file/OEBPS/missing.xhtml?fileId=9')).status).toBe(404)
    source!.close()
  })

  it('does not open an EPUB whose reader info was not saved', async () => {
    await saveDownloadRecord(record())
    await cache.put('/api/v1/books/files/9/serve', new Response(await epubBytes()))

    expect(await openOfflineEpub(5, 9)).toBeNull()
  })
})
