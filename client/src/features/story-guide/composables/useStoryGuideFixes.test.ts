import { effectScope } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoryGuideFix } from '@bookorbit/types'

const content = vi.hoisted(() => ({
  getStoryGuideContent: vi.fn<typeof import('../api/story-guide-content.api').getStoryGuideContent>(),
  listStoryGuideFixes: vi.fn<typeof import('../api/story-guide-content.api').listStoryGuideFixes>(),
  putStoryGuideFix: vi.fn<typeof import('../api/story-guide-content.api').putStoryGuideFix>(),
}))
vi.mock('../api/story-guide-content.api', () => content)

import { clearStoryGuideFixesCache, useStoryGuideFixes } from './useStoryGuideFixes'

const scopes: ReturnType<typeof effectScope>[] = []

function run<T>(factory: () => T): T {
  const scope = effectScope()
  scopes.push(scope)
  return scope.run(factory)!
}

function fix(id: string, second: number, extra: Partial<StoryGuideFix> = {}): StoryGuideFix {
  return {
    id,
    kind: 'rename',
    target: { key: 'holmes', names: ['holmes'] },
    data: { name: id },
    from: null,
    updatedAt: `2026-01-01T00:00:${String(second).padStart(2, '0')}.000Z`,
    deleted: false,
    ...extra,
  }
}

afterEach(() => {
  scopes.splice(0).forEach((scope) => scope.stop())
})

describe('useStoryGuideFixes', () => {
  beforeEach(() => {
    clearStoryGuideFixesCache()
    content.listStoryGuideFixes.mockReset()
    content.putStoryGuideFix.mockReset()
  })

  it('reads every page, drops tombstones and keeps the matching of the last page', async () => {
    content.listStoryGuideFixes
      .mockResolvedValueOnce({ fixes: [fix('a', 1), fix('b', 2)], cursor: '2', hasMore: true, orphans: [], rematched: {} })
      .mockResolvedValueOnce({ fixes: [fix('a', 3, { deleted: true })], cursor: '3', hasMore: false, orphans: ['b'], rematched: { b: 'sherlock' } })
    const fixes = run(() => useStoryGuideFixes(70, true))
    await flushPromises()
    expect(content.listStoryGuideFixes.mock.calls).toEqual([
      [70, ''],
      [70, '2'],
    ])
    expect(fixes.fixes.value.map((item) => item.id)).toEqual(['b'])
    expect([...fixes.orphans.value]).toEqual(['b'])
    expect(fixes.rematched.value).toEqual({ b: 'sherlock' })

    content.listStoryGuideFixes.mockResolvedValueOnce({ fixes: [], cursor: '3', hasMore: false, orphans: [], rematched: {} })
    await fixes.load()
    expect(content.listStoryGuideFixes).toHaveBeenLastCalledWith(70, '3')
  })

  it('writes a fix and undoes it with a tombstone under the same id', async () => {
    content.listStoryGuideFixes.mockResolvedValue({ fixes: [], cursor: '0', hasMore: false, orphans: [], rematched: {} })
    const fixes = run(() => useStoryGuideFixes(70, true))
    await flushPromises()

    const stored = fix('new-id', 5)
    content.putStoryGuideFix.mockResolvedValueOnce(stored)
    await fixes.save({ kind: 'rename', target: stored.target, data: stored.data, from: null, updatedAt: stored.updatedAt }, 'new-id')
    expect(fixes.fixes.value).toEqual([stored])

    content.putStoryGuideFix.mockResolvedValueOnce({ ...stored, updatedAt: '2026-01-01T00:01:00.000Z', deleted: true })
    await fixes.remove(stored)
    const [, id, request] = content.putStoryGuideFix.mock.calls[1]!
    expect(id).toBe('new-id')
    expect(request).toMatchObject({ kind: 'rename', target: stored.target, data: stored.data, deleted: true })
    expect(fixes.fixes.value).toEqual([])
  })

  it('refuses to undo a fix of a kind it does not know', async () => {
    content.listStoryGuideFixes.mockResolvedValue({ fixes: [], cursor: '0', hasMore: false, orphans: [], rematched: {} })
    const fixes = run(() => useStoryGuideFixes(70, false))
    await expect(fixes.remove(fix('x', 1, { kind: 'future' }))).rejects.toThrow("Couldn't save the fix.")
    expect(content.putStoryGuideFix).not.toHaveBeenCalled()
  })

  it('says when the fixes cannot be read', async () => {
    content.listStoryGuideFixes.mockRejectedValueOnce(new Error('Forbidden'))
    const fixes = run(() => useStoryGuideFixes(70, true))
    await flushPromises()
    expect(fixes.error.value).toBe('Forbidden')
  })
})
