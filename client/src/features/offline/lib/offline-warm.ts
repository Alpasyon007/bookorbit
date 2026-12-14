import type { OfflineKind } from './offline-records'

/**
 * Foliate's modules are not precached, so a download fetches them once while online and the
 * service worker keeps the copies. Keep this list in step with client/public/assets/foliate.
 */
const FOLIATE_MODULES = [
  'view.js',
  'epubcfi.js',
  'progress.js',
  'overlayer.js',
  'text-walker.js',
  'streaming-loader.js',
  'iframe-loader.js',
  'epub.js',
  'paginator.js',
  'fixed-layout.js',
  'search.js',
  'tts.js',
  'dict.js',
  'mobi.js',
  'fb2.js',
  'comic-book.js',
  'vendor/fflate.js',
  'vendor/sha1.js',
  'vendor/zip.js',
]

/** Fetches what the reader for this kind loads besides the book, so it opens with no connection. */
export async function warmReaderAssets(kind: OfflineKind): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker?.controller) return
  if (kind === 'ebook') {
    await Promise.all(FOLIATE_MODULES.map((path) => fetch(`/assets/foliate/${path}`).catch(() => null)))
    return
  }
  if (kind === 'pdf') {
    const [, engine] = await Promise.all([import('@/features/reader/pdf-v4/PdfV4ReaderView.vue'), import('@/features/reader/pdf-v4/pdf-engine')])
    await engine.prefetchPdfEngine()
  }
}
