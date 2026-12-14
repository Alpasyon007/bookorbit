import { normalizeText } from './passages'

const BLOCK_TAGS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'br',
  'dd',
  'div',
  'dl',
  'dt',
  'figcaption',
  'figure',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'td',
  'th',
  'tr',
  'ul',
])

/** Ruby annotations would repeat words as readings; the rest never shows as text. */
const SKIPPED_TAGS = new Set(['head', 'noscript', 'rp', 'rt', 'script', 'style', 'template', 'title'])

/** The visible text of a document, fragment or element, one paragraph per line. */
export function nodeText(root: Node): string {
  const parts: string[] = []
  const walk = (node: Node) => {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3) {
        parts.push(child.nodeValue ?? '')
        continue
      }
      if (child.nodeType !== 1) continue
      const element = child as Element
      const tag = element.localName.toLowerCase()
      if (SKIPPED_TAGS.has(tag) || element.hasAttribute('hidden')) continue
      const block = BLOCK_TAGS.has(tag)
      if (block) parts.push('\n')
      walk(element)
      if (block) parts.push('\n')
    }
  }
  walk(root)
  return normalizeText(parts.join(''))
}

/** The text of `doc` from its start up to the end of `until`, as far as the reader has seen it. */
export function textUntil(doc: Document, until: Range): string {
  const root = doc.body ?? doc.documentElement
  if (!root || !root.contains(until.endContainer)) return ''
  const range = doc.createRange()
  range.setStart(root, 0)
  range.setEnd(until.endContainer, until.endOffset)
  return nodeText(range.cloneContents())
}
