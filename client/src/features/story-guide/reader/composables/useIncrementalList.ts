import { computed, ref, watch, type Ref } from 'vue'
import { useIntersectionObserver } from '@vueuse/core'

export const STORY_GUIDE_LIST_PAGE = 60

/**
 * The first `page` items, growing by a page whenever `sentinel` scrolls into view or `more` is
 * called, so a list of thousands renders only what the reader scrolls to. It starts over when
 * `resetKey` changes, so an edit that changes the list keeps what is shown.
 */
export function useIncrementalList<T>(items: Ref<readonly T[]>, resetKey: Ref<unknown>, page = STORY_GUIDE_LIST_PAGE) {
  const limit = ref(page)
  const sentinel = ref<HTMLElement | null>(null)

  const visible = computed(() => items.value.slice(0, limit.value))
  const hasMore = computed(() => items.value.length > limit.value)

  function more(): void {
    if (hasMore.value) limit.value += page
  }

  watch(resetKey, () => {
    limit.value = page
  })

  useIntersectionObserver(sentinel, (records) => {
    if (records.some((record) => record.isIntersecting)) more()
  })

  return { visible, hasMore, more, sentinel }
}
