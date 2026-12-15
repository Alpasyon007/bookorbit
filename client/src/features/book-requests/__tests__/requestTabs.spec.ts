import { describe, expect, it } from 'vitest'
import {
  REQUEST_TABS,
  isRequestListTab,
  isSeriesTabRoutable,
  isSeriesTabVisible,
  requestTabForKey,
  routableRequestTabs,
  visibleRequestTabs,
} from '../requestTabs'

describe('request tabs', () => {
  it('puts the series tab between the book search and the lists', () => {
    expect([...REQUEST_TABS]).toEqual(['search', 'series', 'mine', 'all'])
  })

  it('treats only the two request lists as list tabs', () => {
    expect(REQUEST_TABS.filter(isRequestListTab)).toEqual(['mine', 'all'])
  })

  describe('routable tabs', () => {
    it('gives a manager every tab in order', () => {
      expect(routableRequestTabs({ canManage: true, seriesRoutable: true })).toEqual(['search', 'series', 'mine', 'all'])
    })

    it('keeps every request list from someone who cannot manage requests', () => {
      expect(routableRequestTabs({ canManage: false, seriesRoutable: true })).toEqual(['search', 'series', 'mine'])
    })

    it('drops the series tab on its own, whoever is asking', () => {
      expect(routableRequestTabs({ canManage: true, seriesRoutable: false })).toEqual(['search', 'mine', 'all'])
      expect(routableRequestTabs({ canManage: false, seriesRoutable: false })).toEqual(['search', 'mine'])
    })

    it('always leads with the book search, which is what an unavailable tab falls back to', () => {
      for (const canManage of [true, false]) {
        for (const seriesRoutable of [true, false]) {
          expect(routableRequestTabs({ canManage, seriesRoutable })[0]).toBe('search')
        }
      }
    })
  })

  describe('visible tabs', () => {
    it('shows a manager every tab in order', () => {
      expect(visibleRequestTabs({ canManage: true, seriesVisible: true })).toEqual(['search', 'series', 'mine', 'all'])
    })

    it('hides the all requests tab from someone who cannot manage requests', () => {
      expect(visibleRequestTabs({ canManage: false, seriesVisible: true })).toEqual(['search', 'series', 'mine'])
      expect(visibleRequestTabs({ canManage: false, seriesVisible: false })).toEqual(['search', 'mine'])
    })

    it('hides the series tab on its own', () => {
      expect(visibleRequestTabs({ canManage: true, seriesVisible: false })).toEqual(['search', 'mine', 'all'])
    })
  })

  describe('series tab in the URL', () => {
    it('stands while the settings are not known yet, so a hard load is not rewritten', () => {
      expect(isSeriesTabRoutable({ settingsKnown: false, enabled: false, panelActive: false })).toBe(true)
    })

    it('stands once the settings say the feature is on', () => {
      expect(isSeriesTabRoutable({ settingsKnown: true, enabled: true, panelActive: false })).toBe(true)
    })

    it('falls away once the settings say the feature is off and nothing is on screen', () => {
      expect(isSeriesTabRoutable({ settingsKnown: true, enabled: false, panelActive: false })).toBe(false)
    })

    it('stands for a panel that is still busy after the feature is switched off', () => {
      expect(isSeriesTabRoutable({ settingsKnown: true, enabled: false, panelActive: true })).toBe(true)
    })
  })

  describe('series tab button', () => {
    it('is not drawn before the feature is known to be on, so it never flashes in and out', () => {
      expect(isSeriesTabVisible({ enabled: false, panelActive: false, selected: false })).toBe(false)
    })

    it('is drawn when the feature is on', () => {
      expect(isSeriesTabVisible({ enabled: true, panelActive: false, selected: false })).toBe(true)
    })

    it('is drawn while the panel has something to show, from any tab', () => {
      expect(isSeriesTabVisible({ enabled: false, panelActive: true, selected: false })).toBe(true)
    })

    it('is drawn while it is the open tab, so the open panel is never left without its tab', () => {
      expect(isSeriesTabVisible({ enabled: false, panelActive: false, selected: true })).toBe(true)
    })

    it('is routable whenever it is drawn for a reason other than being open', () => {
      for (const enabled of [true, false]) {
        for (const panelActive of [true, false]) {
          if (!isSeriesTabVisible({ enabled, panelActive, selected: false })) continue
          expect(isSeriesTabRoutable({ settingsKnown: true, enabled, panelActive })).toBe(true)
        }
      }
    })
  })
})

describe('requestTabForKey', () => {
  const tabs = ['search', 'series', 'mine'] as const

  it('moves to the neighbouring tab and wraps at either end', () => {
    expect(requestTabForKey(tabs, 'search', 'ArrowRight')).toBe('series')
    expect(requestTabForKey(tabs, 'mine', 'ArrowRight')).toBe('search')
    expect(requestTabForKey(tabs, 'search', 'ArrowLeft')).toBe('mine')
    expect(requestTabForKey(tabs, 'series', 'ArrowLeft')).toBe('search')
  })

  it('jumps to the first and the last tab', () => {
    expect(requestTabForKey(tabs, 'mine', 'Home')).toBe('search')
    expect(requestTabForKey(tabs, 'search', 'End')).toBe('mine')
  })

  it('leaves every other key, and a tab that is not on screen, alone', () => {
    expect(requestTabForKey(tabs, 'search', 'Enter')).toBeNull()
    expect(requestTabForKey(tabs, 'all', 'ArrowRight')).toBeNull()
  })
})
