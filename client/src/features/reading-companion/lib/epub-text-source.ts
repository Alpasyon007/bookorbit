import { nodeText, textUntil } from './dom-text'
import type { CompanionChapter, CompanionPosition, ReadingCompanionTextSource } from './text-source'

interface FoliateSection {
  linear?: string
  createDocument?: () => Promise<Document>
}

interface FoliateTocItem {
  label?: string
  href?: string
  subitems?: FoliateTocItem[] | null
}

/** The parts of Foliate's `<foliate-view>` the companion reads. */
interface FoliateViewLike {
  book?: { sections?: FoliateSection[]; toc?: FoliateTocItem[] }
  lastLocation?: { range?: Range | null; fraction?: number; tocItem?: { label?: string } | null } | null
  renderer?: { getContents?: () => { index: number; doc?: Document }[] }
  resolveNavigation?: (target: string) => { index?: number } | null | Promise<{ index?: number } | null>
}

interface ChapterGroup {
  key: string
  label: string | null
  first: number
  last: number
}

/** Section texts kept for the session, so repeated questions do not parse the same files again. */
const MAX_CACHED_CHARS = 8_000_000

/**
 * Reads an open EPUB through Foliate: each spine section is parsed with `createDocument()`, and the
 * section on screen is cut at the end of the visible range (`lastLocation.range`), so text after the
 * reader's page is never read. Chapters come from the table of contents; sections without an entry
 * of their own belong to the chapter before them.
 */
export function createEpubTextSource(getView: () => unknown, getLanguage: () => string): ReadingCompanionTextSource {
  const texts = new Map<number, string>()
  let cachedChars = 0
  let groups: ChapterGroup[] | null = null
  let groupsFor: unknown = null

  const view = () => (getView() as FoliateViewLike | null) ?? null

  /** In a fixed-layout spread two sections are on screen; the one holding the visible range's end is the later. */
  function current(): { index: number; doc: Document | null } | null {
    const contents = view()?.renderer?.getContents?.() ?? []
    const end = view()?.lastLocation?.range?.endContainer
    const shown = (end && contents.find((content) => content.doc?.contains(end))) || contents[contents.length - 1]
    return shown && typeof shown.index === 'number' ? { index: shown.index, doc: shown.doc ?? null } : null
  }

  async function sectionText(index: number): Promise<string> {
    const known = texts.get(index)
    if (known !== undefined) return known
    const section = view()?.book?.sections?.[index]
    if (!section?.createDocument || section.linear === 'no') return ''
    const doc = await section.createDocument()
    const text = nodeText(doc.body ?? doc.documentElement)
    if (cachedChars + text.length > MAX_CACHED_CHARS) {
      texts.clear()
      cachedChars = 0
    }
    texts.set(index, text)
    cachedChars += text.length
    return text
  }

  function currentSectionText(): string {
    const shown = current()
    const range = view()?.lastLocation?.range
    if (!shown?.doc || !range) return ''
    return textUntil(shown.doc, range)
  }

  async function chapterGroups(): Promise<ChapterGroup[]> {
    const foliate = view()
    if (groups && groupsFor === foliate) return groups
    const sectionCount = foliate?.book?.sections?.length ?? 0
    const starts = new Map<number, string | null>([[0, null]])
    for (const item of flattenToc(foliate?.book?.toc ?? [])) {
      const index = await resolveIndex(foliate, item.href)
      if (index === null || index >= sectionCount) continue
      const label = item.label?.trim() || null
      if (!starts.has(index) || (starts.get(index) === null && label)) starts.set(index, label)
    }
    const firsts = [...starts.keys()].sort((a, b) => a - b)
    groups = firsts.map((first, position) => ({
      key: `s${first}`,
      label: starts.get(first) ?? null,
      first,
      last: (firsts[position + 1] ?? sectionCount) - 1,
    }))
    groupsFor = foliate
    return groups
  }

  async function groupText(group: ChapterGroup, until?: number): Promise<string[]> {
    const parts: string[] = []
    for (let index = group.first; index <= Math.min(group.last, until ?? group.last); index++) {
      const text = await sectionText(index)
      if (text) parts.push(text)
    }
    return parts
  }

  return {
    position(): CompanionPosition | null {
      const shown = current()
      if (!shown) return null
      const location = view()?.lastLocation
      const label = location?.tocItem?.label?.trim() || null
      const fraction = typeof location?.fraction === 'number' && Number.isFinite(location.fraction) ? location.fraction : null
      return { index: shown.index, chapterLabel: label, fraction }
    },
    bookLanguage: getLanguage,
    async textSoFar() {
      const shown = current()
      if (!shown) return []
      const parts: string[] = []
      for (let index = 0; index < shown.index; index++) {
        const text = await sectionText(index)
        if (text) parts.push(text)
      }
      const tail = currentSectionText()
      if (tail) parts.push(tail)
      return parts
    },
    async recentText(chars: number) {
      const shown = current()
      if (!shown) return ''
      const parts = [currentSectionText()].filter(Boolean)
      let length = parts[0]?.length ?? 0
      for (let index = shown.index - 1; index >= 0 && length < chars; index--) {
        const text = await sectionText(index)
        if (!text) continue
        parts.unshift(text)
        length += text.length + 1
      }
      return parts.join('\n')
    },
    async chapterSoFar() {
      const shown = current()
      if (!shown) return ''
      const group = (await chapterGroups()).find((candidate) => candidate.first <= shown.index && shown.index <= candidate.last)
      const before = group && group.first < shown.index ? await groupText(group, shown.index - 1) : []
      return [...before, currentSectionText()].filter(Boolean).join('\n')
    },
    async finishedChapters(): Promise<CompanionChapter[]> {
      const shown = current()
      if (!shown) return []
      const all = await chapterGroups()
      return all
        .map((group, position) => ({ group, ordinal: position + 1 }))
        .filter(({ group }) => group.last < shown.index)
        .map(({ group, ordinal }) => ({ key: group.key, label: group.label, ordinal }))
    },
    async chapterText(key: string) {
      const shown = current()
      const group = (await chapterGroups()).find((candidate) => candidate.key === key)
      if (!shown || !group || group.last >= shown.index) return ''
      return (await groupText(group)).join('\n')
    },
  }
}

function flattenToc(items: FoliateTocItem[]): FoliateTocItem[] {
  return items.flatMap((item) => [item, ...flattenToc(item.subitems ?? [])])
}

async function resolveIndex(view: FoliateViewLike | null, href: string | undefined): Promise<number | null> {
  if (!view?.resolveNavigation || !href) return null
  try {
    const resolved = await Promise.resolve(view.resolveNavigation(href))
    return typeof resolved?.index === 'number' ? resolved.index : null
  } catch {
    return null
  }
}
