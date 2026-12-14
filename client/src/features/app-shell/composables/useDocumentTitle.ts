import { onScopeDispose, readonly, ref } from 'vue'
import { APP_TITLE, formatPageTitle } from '@/lib/page-title'

const TITLE_SUFFIX = formatPageTitle('-').slice(1)

/** The page's own part of `document.title`, or an empty string while the page has none. */
export function leafTitle(full: string): string {
  if (full.endsWith(TITLE_SUFFIX)) return full.slice(0, -TITLE_SUFFIX.length)
  return full === APP_TITLE ? '' : full
}

const KIND_SEPARATOR = ' · '

/**
 * Detail pages title themselves `Kind · Name` (`Edit Metadata · Dune`); a phone's top bar only has
 * room for the name, and the page's own tabs already say which part is open.
 */
export function subjectTitle(leaf: string): string {
  const at = leaf.indexOf(KIND_SEPARATOR)
  return at > 0 ? leaf.slice(at + KIND_SEPARATOR.length) : leaf
}

/**
 * Follows the document title, which the router sets from route meta and detail pages refine with
 * the loaded name (a book's title, say), so the app's top bar can show the same words.
 */
export function useDocumentTitle() {
  const title = ref(leafTitle(document.title))
  const observer = new MutationObserver(() => {
    title.value = leafTitle(document.title)
  })
  observer.observe(document.head, { subtree: true, childList: true, characterData: true })
  onScopeDispose(() => observer.disconnect())
  return readonly(title)
}
