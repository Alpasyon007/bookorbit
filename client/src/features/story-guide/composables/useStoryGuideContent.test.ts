import { effectScope, nextTick, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoryGuidePayloadV1 } from '@bookorbit/types'

const content = vi.hoisted(() => ({ getStoryGuideContent: vi.fn<typeof import('../api/story-guide-content.api').getStoryGuideContent>() }))
vi.mock('../api/story-guide-content.api', () => content)

import type { StoryGuideContentFetch } from '../api/story-guide-content.api'
import { clearStoryGuideContentCache, useStoryGuideContent } from './useStoryGuideContent'

const payload = { format: 1, sections: [], entities: [], ties: [] } as unknown as StoryGuidePayloadV1
const scopes: ReturnType<typeof effectScope>[] = []

function setup(fileId = 70, active = true) {
  const scope = effectScope()
  scopes.push(scope)
  const on = ref(active)
  const state = scope.run(() => useStoryGuideContent(fileId, on))!
  return { ...state, on }
}

describe('useStoryGuideContent', () => {
  beforeEach(() => {
    clearStoryGuideContentCache()
    content.getStoryGuideContent.mockReset()
  })

  afterEach(() => {
    scopes.splice(0).forEach((scope) => scope.stop())
  })

  it('reads nothing until it is active, then the guide', async () => {
    let answer!: (value: StoryGuideContentFetch) => void
    content.getStoryGuideContent.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const guide = setup(70, false)
    await flushPromises()
    expect(content.getStoryGuideContent).not.toHaveBeenCalled()
    expect(guide.state.value).toBe('idle')
    guide.on.value = true
    await nextTick()
    expect(guide.state.value).toBe('loading')
    answer({ kind: 'fresh', payload, etag: '"a"' })
    await flushPromises()
    expect(content.getStoryGuideContent).toHaveBeenCalledWith(70, null)
    expect(guide.state.value).toBe('ready')
    expect(guide.payload.value).toEqual(payload)
  })

  it('shows a held guide at once and checks it with its ETag', async () => {
    content.getStoryGuideContent.mockResolvedValueOnce({ kind: 'fresh', payload, etag: '"a"' })
    setup()
    await flushPromises()

    let answer!: (value: StoryGuideContentFetch) => void
    content.getStoryGuideContent.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const again = setup()
    expect(again.state.value).toBe('ready')
    expect(again.payload.value).toEqual(payload)
    expect(content.getStoryGuideContent).toHaveBeenLastCalledWith(70, '"a"')
    answer({ kind: 'not-modified' })
    await flushPromises()
    expect(again.state.value).toBe('ready')

    content.getStoryGuideContent.mockRejectedValueOnce(new Error('offline'))
    await again.reload()
    expect(again.state.value).toBe('ready')
    expect(again.error.value).toBeNull()
  })

  it('says why a guide is missing and forgets a held one', async () => {
    content.getStoryGuideContent.mockResolvedValueOnce({ kind: 'fresh', payload, etag: '"a"' })
    const guide = setup()
    await flushPromises()
    content.getStoryGuideContent.mockResolvedValueOnce({ kind: 'missing', reason: 'none' })
    await guide.reload()
    expect(guide.state.value).toBe('missing')
    expect(guide.missingReason.value).toBe('none')
    expect(guide.payload.value).toBeNull()
    content.getStoryGuideContent.mockResolvedValueOnce({ kind: 'missing', reason: 'format' })
    await guide.reload()
    expect(content.getStoryGuideContent).toHaveBeenLastCalledWith(70, null)
    expect(guide.missingReason.value).toBe('format')
  })

  it('fails with a message when nothing is held', async () => {
    content.getStoryGuideContent.mockRejectedValueOnce(new Error('Server down'))
    const guide = setup()
    await flushPromises()
    expect(guide.state.value).toBe('error')
    expect(guide.error.value).toBe('Server down')
  })
})
