import { computed, ref, watch, type Ref } from 'vue'
import { refDebounced } from '@vueuse/core'
import { STORY_GUIDE_FIX_TABS } from '@bookorbit/types'

import { entriesOfTab, groupTies, searchGuide, tiesOf, type StoryGuideSort } from '../lib/story-guide-browse'
import type { PersonalGuide } from '../lib/story-guide-edits'
import type { RevealedEntry, StoryGuideTab } from '../lib/story-guide-reveal'

export type StoryGuideSection = StoryGuideTab | 'ties' | 'story'

export const STORY_GUIDE_SEARCH_DEBOUNCE_MS = 200

/** Which list the panel shows, the search, and the entries opened one from another. */
export function useStoryGuideReaderView(guide: Ref<PersonalGuide | null>) {
  const section = ref<StoryGuideSection>('person')
  const query = ref('')
  const searchedQuery = refDebounced(query, STORY_GUIDE_SEARCH_DEBOUNCE_MS)
  const sort = ref<StoryGuideSort>('name')
  const showHidden = ref(false)
  const trail = ref<string[]>([])

  const sections = computed<StoryGuideSection[]>(() => {
    const listed: StoryGuideSection[] = [...STORY_GUIDE_FIX_TABS, 'ties']
    if (guide.value?.summaries.length) listed.push('story')
    return listed
  })

  const counts = computed<Record<StoryGuideSection, number>>(() => {
    const value = guide.value
    const counts = { person: 0, place: 0, term: 0, ties: value?.ties.length ?? 0, story: value?.summaries.length ?? 0 }
    for (const entry of value?.entries ?? []) counts[entry.tab]++
    return counts
  })

  /** An entry that is no longer revealed, after the reader went back, closes rather than shows. */
  const selected = computed<RevealedEntry | null>(() => {
    const key = trail.value.at(-1)
    return key ? (guide.value?.entryByKey.get(key) ?? null) : null
  })

  const isSearching = computed(() => searchedQuery.value.trim().length > 0)
  const results = computed(() =>
    guide.value && isSearching.value ? searchGuide(guide.value.entries, guide.value.summaries, searchedQuery.value) : null,
  )
  const entries = computed(() => {
    const value = guide.value
    const current = section.value
    return value && current !== 'ties' && current !== 'story' ? entriesOfTab(value.entries, current, sort.value) : []
  })
  const hidden = computed(() => {
    const value = guide.value
    const current = section.value
    return value && current !== 'ties' && current !== 'story' ? entriesOfTab(value.hidden, current, sort.value) : []
  })
  const tieGroups = computed(() => groupTies(guide.value?.ties ?? []))
  const story = computed(() => [...(guide.value?.summaries ?? [])].reverse())
  const selectedTies = computed(() => (guide.value && selected.value ? tiesOf(guide.value.ties, selected.value) : []))

  watch(searchedQuery, () => {
    trail.value = []
  })

  function selectSection(next: StoryGuideSection): void {
    section.value = next
    trail.value = []
  }

  function openEntry(key: string): void {
    if (trail.value.at(-1) !== key) trail.value = [...trail.value, key]
  }

  function back(): void {
    trail.value = trail.value.slice(0, -1)
  }

  function clearSearch(): void {
    query.value = ''
  }

  return {
    section,
    sections,
    counts,
    query,
    sort,
    showHidden,
    selected,
    isSearching,
    results,
    entries,
    hidden,
    tieGroups,
    story,
    selectedTies,
    selectSection,
    openEntry,
    back,
    clearSearch,
  }
}

export type StoryGuideReaderView = ReturnType<typeof useStoryGuideReaderView>
