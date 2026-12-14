import { computed } from 'vue'
import type { MetadataCandidate, VisualMatch } from '@bookorbit/types'
import { useMetadataSearch } from '@/features/book/composables/useMetadataSearch'
import { ScanError, visualMatch } from '../api/cameraScanApi'
import { findIsbn, toIsbn } from '../lib/barcode'
import { drawPhoto, PHOTO_LONG_EDGE } from '../lib/photo'
import { useScanJob } from './useScanJob'

export interface BarcodeLookup {
  isbn: string
  /** The reader's own copies of this ISBN. Empty when it is not in their libraries. */
  matches: VisualMatch[]
}

/** What the metadata providers call the book behind an ISBN, so a request is for a named book. */
export interface IsbnIdentity {
  title: string
  author: string | null
}

export function identityOf(candidates: readonly MetadataCandidate[]): IsbnIdentity | null {
  for (const candidate of candidates) {
    const title = (candidate.displayTitle ?? candidate.title)?.trim()
    if (title) return { title, author: candidate.authors?.[0]?.trim() || null }
  }
  return null
}

/**
 * A book's barcode, from the live camera, a photo or typed digits, to whether the reader already
 * owns it, and when they do not, to the book the metadata providers know by that ISBN.
 */
export function useBarcodeLookup() {
  const job = useScanJob<BarcodeLookup>()
  const metadata = useMetadataSearch()

  const identity = computed(() => identityOf(metadata.results.value))
  const identifying = computed(() => metadata.isStreaming.value && identity.value === null)

  async function owned(isbn: string, signal: AbortSignal): Promise<BarcodeLookup> {
    const response = await visualMatch({ lines: [], isbn }, signal)
    if (response.matches.length === 0) void metadata.search({ isbn })
    return { isbn, matches: response.matches }
  }

  function lookUp(isbn: string): Promise<BarcodeLookup | null> {
    return job.run((signal) => owned(isbn, signal))
  }

  /** False when the digits are not an ISBN, so the field can say so without a request. */
  function lookUpTyped(raw: string): boolean {
    const isbn = toIsbn(raw)
    if (!isbn) return false
    void lookUp(isbn)
    return true
  }

  function scanPhoto(file: Blob): Promise<BarcodeLookup | null> {
    return job.run(async (signal) => {
      const isbn = await findIsbn(await drawPhoto(file, PHOTO_LONG_EDGE.barcode))
      if (!isbn) throw new ScanError('noBarcode')
      return owned(isbn, signal)
    })
  }

  return { phase: job.phase, result: job.result, failure: job.failure, identity, identifying, lookUp, lookUpTyped, scanPhoto, reset: job.reset }
}
