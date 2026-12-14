import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { Permission, type PutStoryGuideFixRequest, type StoryEdit, type StoryGuideFix } from '@bookorbit/types'

import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useStoryEdits } from '../../composables/useStoryEdits'
import { useStoryGuideContent } from '../../composables/useStoryGuideContent'
import { useStoryGuideFixes } from '../../composables/useStoryGuideFixes'
import { applyStoryEdits, storyEditData, type StoryEditKind } from '../lib/story-guide-edits'
import { fixesOfEntry } from '../lib/story-guide-fix-labels'
import { storyGuidePositionOf, type StoryGuideReaderLocation } from '../lib/story-guide-position'
import { revealStoryGuide, type RevealedEntry, type StoryGuideTab } from '../lib/story-guide-reveal'

export interface StoryGuideReaderOptions {
  bookId: MaybeRefOrGetter<number>
  fileId: MaybeRefOrGetter<number>
  open: MaybeRefOrGetter<boolean>
  location: MaybeRefOrGetter<StoryGuideReaderLocation | null>
  /** Reading progress from 0 to 1, kept with the reader's own edits. */
  progress: MaybeRefOrGetter<number | null | undefined>
}

/** What the reader wants an entry to be for them; null clears that change. */
export interface StoryEditChanges {
  name?: string | null
  tab?: StoryGuideTab | null
  note?: string | null
  hidden?: boolean
}

export class StoryEditTooLargeError extends Error {}

/**
 * The story guide as the reader may see it where they are: the guide served for the file, limited
 * to what they have read, with their own edits over it. Also the shared fixes, for people who may
 * make them. Nothing is read or measured while the panel is closed.
 */
export function useStoryGuideReader(options: StoryGuideReaderOptions) {
  const { hasPermission } = usePermissions()
  const canFix = computed(() => hasPermission(Permission.LibraryGenerateStoryGuide))
  const isOpen = () => toValue(options.open)

  const content = useStoryGuideContent(options.fileId, isOpen)
  const guideReady = () => isOpen() && content.state.value === 'ready'
  const edits = useStoryEdits(options.bookId, guideReady)
  const fixes = useStoryGuideFixes(options.fileId, () => guideReady() && canFix.value)

  const position = computed(() => (isOpen() ? storyGuidePositionOf(toValue(options.location)) : null))
  const revealed = computed(() => {
    const payload = content.payload.value
    return payload && position.value ? revealStoryGuide(payload, position.value) : null
  })
  const guide = computed(() => (revealed.value ? applyStoryEdits(revealed.value, edits.edits.value) : null))

  function editsOf(entry: RevealedEntry): Partial<Record<StoryEditKind, StoryEdit>> {
    return guide.value?.editsByEntry.get(entry) ?? {}
  }

  function fixesOf(entry: RevealedEntry): StoryGuideFix[] {
    return canFix.value ? fixesOfEntry(fixes.fixes.value, fixes.rematched.value, entry) : []
  }

  function progressNow(): number | null {
    const value = toValue(options.progress)
    return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null
  }

  async function writeEdit(
    entry: RevealedEntry,
    kind: StoryEditKind,
    held: StoryEdit | undefined,
    fields: Record<string, unknown> | null,
  ): Promise<void> {
    if (fields === null) {
      if (held) await edits.remove(held)
      return
    }
    const data = storyEditData(entry.target, fields)
    if (!data) throw new StoryEditTooLargeError()
    await edits.save({ id: held?.id, kind, data, position: progressNow() })
  }

  /**
   * Writes only what changed, against the edits held when it was called: each write changes the
   * guide, and with it the entry objects. Throws a localized error, or `StoryEditTooLargeError`.
   */
  async function saveEdits(entry: RevealedEntry, changes: StoryEditChanges): Promise<void> {
    const held = editsOf(entry)
    const heldText = (edit: StoryEdit | undefined, field: string) => {
      const value = edit?.data[field]
      return typeof value === 'string' ? value : null
    }
    if (changes.name !== undefined) {
      const name = changes.name?.trim() || null
      if (name !== heldText(held.rename, 'name')) await writeEdit(entry, 'rename', held.rename, name ? { name } : null)
    }
    if (changes.tab !== undefined && changes.tab !== heldText(held.kind, 'kind')) {
      await writeEdit(entry, 'kind', held.kind, changes.tab ? { kind: changes.tab } : null)
    }
    if (changes.note !== undefined) {
      const note = changes.note?.trim() || null
      if (note !== heldText(held.note, 'text')) await writeEdit(entry, 'note', held.note, note ? { text: note } : null)
    }
    if (changes.hidden !== undefined && changes.hidden !== !!held.hide) await writeEdit(entry, 'hide', held.hide, changes.hidden ? {} : null)
  }

  async function afterFix(): Promise<void> {
    await Promise.all([content.reload(), fixes.load()])
  }

  /** Throws a localized error the caller shows. */
  async function submitFix(request: PutStoryGuideFixRequest): Promise<void> {
    await fixes.save(request)
    await afterFix()
  }

  async function undoFix(fix: StoryGuideFix): Promise<void> {
    await fixes.remove(fix)
    await afterFix()
  }

  return {
    canFix,
    content,
    edits,
    fixes,
    position,
    guide,
    editsOf,
    fixesOf,
    saveEdits,
    submitFix,
    undoFix,
  }
}

export type StoryGuideReader = ReturnType<typeof useStoryGuideReader>
