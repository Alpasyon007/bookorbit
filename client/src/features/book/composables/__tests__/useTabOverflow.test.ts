import { describe, expect, it } from 'vitest'
import { fitTabs } from '../useTabOverflow'

describe('fitTabs', () => {
  const widths = [70, 120, 60, 110, 90]

  it('shows every tab when the row has room', () => {
    expect(fitTabs(widths, 450, 80, 0)).toEqual([0, 1, 2, 3, 4])
  })

  it('keeps the leading tabs that fit beside the More button', () => {
    expect(fitTabs(widths, 340, 80, 0)).toEqual([0, 1, 2])
  })

  it('keeps the active tab in the row even when it sits past the others', () => {
    expect(fitTabs(widths, 340, 80, 4)).toEqual([0, 4])
  })

  it('keeps tabs in order and stops at the first one that does not fit', () => {
    expect(fitTabs([70, 200, 40], 260, 60, 0)).toEqual([0])
  })

  it('still shows the active tab when nothing else fits', () => {
    expect(fitTabs(widths, 100, 80, 3)).toEqual([3])
  })
})
