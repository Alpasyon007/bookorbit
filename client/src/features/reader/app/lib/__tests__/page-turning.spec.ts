import { describe, expect, it } from 'vitest'
import { TAP_ZONE_LAYOUTS, TAP_ZONES, isPageTurnStyle, isTapZoneLayout, tapActionAt } from '../page-turning'

describe('tapActionAt', () => {
  it('turns pages at both sides and shows the controls in the middle', () => {
    expect(tapActionAt('sides', 0, 0.5)).toBe('back')
    expect(tapActionAt('sides', 0.29, 0.9)).toBe('back')
    expect(tapActionAt('sides', 0.5, 0.5)).toBe('controls')
    expect(tapActionAt('sides', 0.71, 0.1)).toBe('next')
    expect(tapActionAt('sides', 0.99, 0.99)).toBe('next')
  })

  it('gives most of the page to the next page when asked to', () => {
    expect(tapActionAt('forward', 0.5, 0.1)).toBe('controls')
    expect(tapActionAt('forward', 0.1, 0.5)).toBe('back')
    expect(tapActionAt('forward', 0.5, 0.5)).toBe('next')
    expect(tapActionAt('forward', 0.95, 0.95)).toBe('next')
  })

  it('leaves every tap to the controls when off', () => {
    expect(tapActionAt('off', 0.01, 0.5)).toBe('controls')
    expect(tapActionAt('off', 0.99, 0.5)).toBe('controls')
  })

  it('mirrors the sides for books read right to left', () => {
    expect(tapActionAt('sides', 0.1, 0.5, true)).toBe('next')
    expect(tapActionAt('sides', 0.9, 0.5, true)).toBe('back')
    expect(tapActionAt('forward', 0.9, 0.5, true)).toBe('back')
    expect(tapActionAt('forward', 0.1, 0.5, true)).toBe('next')
  })

  it('covers the whole page in every layout', () => {
    for (const layout of TAP_ZONE_LAYOUTS) {
      expect(TAP_ZONES[layout].reduce((area, zone) => area + zone.width * zone.height, 0)).toBe(10_000)
    }
  })
})

describe('stored values', () => {
  it('accepts only the choices the app offers', () => {
    expect(isPageTurnStyle('fade')).toBe(true)
    expect(isPageTurnStyle('curl')).toBe(false)
    expect(isTapZoneLayout('forward')).toBe(true)
    expect(isTapZoneLayout(null)).toBe(false)
  })
})
