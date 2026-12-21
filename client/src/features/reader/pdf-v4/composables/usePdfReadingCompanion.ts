import type { Ref } from 'vue'
import { usePageList } from '@embedpdf/vue/runtime'
import { useSelection } from '@embedpdf/vue/selection'
import { isAppShellActive } from '@/features/app-shell/composables/useAppShell'
import { useReadingCompanion } from '@/features/reading-companion/composables/useReadingCompanion'
import { createPagedTextSource } from '@/features/reading-companion/lib/text-source'

interface UsePdfReadingCompanionOptions {
  fileId: number
  /** Zero-based page the stage shows. */
  currentPageIndex: Readonly<Ref<number>>
  pageCount: Readonly<Ref<number>>
  documentReady: () => boolean
  bookLanguage: () => string | null | undefined
}

/**
 * BookOrbit++ reading companion for PDF. Page text comes from the engine's text layer through the
 * selection plugin, so it costs no request; a PDF that forbids copying has no text to send.
 */
export function usePdfReadingCompanion(options: UsePdfReadingCompanionOptions) {
  const selection = useSelection()
  const pages = usePageList()

  function canCopy(): boolean {
    try {
      return selection.canCopy()
    } catch {
      return false
    }
  }

  async function pageText(pageIndex: number): Promise<string> {
    const list = pages.value
    const page = list[pageIndex]
    if (!page || !canCopy()) return ''
    const next = list[pageIndex + 1]
    // The engine clamps an index past the page's last character, so the last page reads to its end.
    const end = next ? { page: next.ref, index: 0 } : { page: page.ref, index: Number.MAX_SAFE_INTEGER }
    return selection.readTextInRange({ start: { page: page.ref, index: 0 }, end })
  }

  return useReadingCompanion({
    fileId: options.fileId,
    enabled: isAppShellActive(),
    source: createPagedTextSource({
      pageCount: () => options.pageCount.value,
      currentPage: () => (options.documentReady() && options.pageCount.value > 0 ? options.currentPageIndex.value : null),
      pageText,
      bookLanguage: () => options.bookLanguage() || 'en',
    }),
  })
}
