import { effectScope } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoryEdit } from '@bookorbit/types'

const edits = vi.hoisted(() => ({
  listStoryEdits: vi.fn<typeof import('../api/story-edits.api').listStoryEdits>(),
  putStoryEdit: vi.fn<(bookId: number, id: string, request: Omit<StoryEdit, 'id'>) => Promise<StoryEdit>>(),
}))
vi.mock('../api/story-edits.api', () => edits)

import { clearStoryEditsCache, useStoryEdits } from './useStoryEdits'

const scopes: ReturnType<typeof effectScope>[] = []

function run<T>(factory: () => T): T {
  const scope = effectScope()
  scopes.push(scope)
  return scope.run(factory)!
}

function edit(id: string, second: number, extra: Partial<StoryEdit> = {}): StoryEdit {
  return {
    id,
    kind: 'note',
    data: { text: id },
    position: 0.5,
    updatedAt: `2026-01-01T00:00:${String(second).padStart(2, '0')}.000Z`,
    deleted: false,
    ...extra,
  }
}

afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.stop())
})

describe('useStoryEdits', () => {
  beforeEach(() => {
    clearStoryEditsCache()
    edits.listStoryEdits.mockReset()
    edits.putStoryEdit.mockReset()
  })

  it('reads a book’s edits, replaces one by id and deletes it', async () => {
    edits.listStoryEdits.mockResolvedValueOnce({ edits: [edit('a', 1), edit('b', 2)], cursor: '2', hasMore: false })
    const state = run(() => useStoryEdits(7, true))
    await flushPromises()
    expect(state.edits.value.map((item) => item.id)).toEqual(['a', 'b'])

    edits.putStoryEdit.mockImplementationOnce((_book: number, id: string, request: Omit<StoryEdit, 'id'>) => Promise.resolve({ id, ...request }))
    await state.save({ id: 'a', kind: 'note', data: { text: 'changed' }, position: 0.7 })
    expect(edits.putStoryEdit).toHaveBeenLastCalledWith(
      7,
      'a',
      expect.objectContaining({ kind: 'note', data: { text: 'changed' }, position: 0.7, deleted: false }),
    )
    expect(state.edits.value.find((item) => item.id === 'a')!.data).toEqual({ text: 'changed' })

    edits.putStoryEdit.mockImplementationOnce((_book: number, id: string, request: Omit<StoryEdit, 'id'>) => Promise.resolve({ id, ...request }))
    await state.remove(state.edits.value.find((item) => item.id === 'b')!)
    expect(edits.putStoryEdit).toHaveBeenLastCalledWith(7, 'b', expect.objectContaining({ deleted: true }))
    expect(state.edits.value.map((item) => item.id)).toEqual(['a'])
  })

  it('gives a new edit a fresh id', async () => {
    edits.listStoryEdits.mockResolvedValue({ edits: [], cursor: '', hasMore: false })
    const state = run(() => useStoryEdits(7, true))
    await flushPromises()
    edits.putStoryEdit.mockImplementationOnce((_book: number, id: string, request: Omit<StoryEdit, 'id'>) => Promise.resolve({ id, ...request }))
    const saved = await state.save({ kind: 'hide', data: {}, position: null })
    expect(saved.id).toMatch(/^[0-9a-f-]{36}$/)
  })
})
