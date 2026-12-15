import { computed, ref, toValue, type MaybeRefOrGetter, type Ref } from 'vue'
import { useResizeObserver } from '@vueuse/core'

/**
 * The indexes of the tabs that fit in one row of `available` width, in order. When they do not all fit,
 * the row also needs room for the More button, and the active tab stays in it wherever it sits.
 */
export function fitTabs(widths: number[], available: number, more: number, active: number): number[] {
  const total = widths.reduce((sum, width) => sum + width, 0)
  if (total <= available) return widths.map((_, index) => index)

  let budget = available - more - (widths[active] ?? 0)
  const shown: number[] = []
  for (const [index, width] of widths.entries()) {
    if (index === active) continue
    if (width > budget) break
    budget -= width
    shown.push(index)
  }
  if (active >= 0 && active < widths.length) shown.push(active)
  return shown.sort((a, b) => a - b)
}

/**
 * Keeps a tab row on one line without scrolling. `ruler` is an invisible copy of the row holding every
 * tab and then the More button, so their widths are known even while some are hidden.
 */
export function useTabOverflow(
  strip: Ref<HTMLElement | null>,
  ruler: Ref<HTMLElement | null>,
  count: MaybeRefOrGetter<number>,
  active: MaybeRefOrGetter<number>,
) {
  const widths = ref<number[]>([])
  const more = ref(0)
  const available = ref(0)

  function measure() {
    const items = Array.from(ruler.value?.children ?? []).map((item) => item.getBoundingClientRect().width)
    more.value = items.pop() ?? 0
    widths.value = items
    available.value = strip.value?.clientWidth ?? 0
  }

  useResizeObserver(strip, measure)
  useResizeObserver(ruler, measure)

  const visible = computed(() => {
    const total = toValue(count)
    if (widths.value.length !== total || available.value === 0) return Array.from({ length: total }, (_, index) => index)
    return fitTabs(widths.value, available.value, more.value, toValue(active))
  })

  return { visible }
}
