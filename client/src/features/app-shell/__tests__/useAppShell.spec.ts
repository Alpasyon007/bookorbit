import { afterEach, describe, expect, it, vi } from 'vitest'
import { markAppShellDocument } from '../composables/useAppShell'

const app = vi.hoisted(() => ({ bundled: false, startSystemBarsSync: vi.fn<() => void>() }))
vi.mock('@/features/native/net/server-origin', () => ({ isBundledApp: () => app.bundled }))
vi.mock('@/features/native/system-bars/systemBars', () => ({ startSystemBarsSync: app.startSystemBarsSync }))

afterEach(() => {
  app.bundled = false
  app.startSystemBarsSync.mockReset()
  document.documentElement.removeAttribute('data-app-shell')
})

describe('markAppShellDocument', () => {
  it('leaves a browser page alone', () => {
    markAppShellDocument()

    expect(document.documentElement.hasAttribute('data-app-shell')).toBe(false)
    expect(app.startSystemBarsSync).not.toHaveBeenCalled()
  })

  it('marks the app document and keeps the status bar on the app theme', () => {
    app.bundled = true

    markAppShellDocument()

    expect(document.documentElement.hasAttribute('data-app-shell')).toBe(true)
    expect(app.startSystemBarsSync).toHaveBeenCalledOnce()
  })
})
