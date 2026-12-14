import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import type { BookDetail } from '@bookorbit/types'
import type { BookOrbitWidgetPlugin } from '../widget-plugin'
import { useReaderWidgetReport, type ReaderWidgetReportOptions } from '../useReaderWidgetReport'

vi.mock('@/lib/api', () => ({ api: vi.fn<() => Promise<Response>>() }))

const DETAIL = {
  title: 'Dune',
  authors: [{ id: 1, name: 'Frank Herbert', sortName: null }],
  files: [],
  coverSource: null,
  coverVersion: 'v1',
} as unknown as BookDetail

function installApp() {
  const plugin = {
    update: vi.fn<BookOrbitWidgetPlugin['update']>().mockResolvedValue(undefined),
    clear: vi.fn<BookOrbitWidgetPlugin['clear']>().mockResolvedValue(undefined),
  }
  vi.stubEnv('MODE', 'app')
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { BookOrbitWidget: plugin } }
  return plugin
}

function mountReader(options: Partial<ReaderWidgetReportOptions> = {}) {
  const detail = ref<BookDetail | null>(null)
  const percentage = ref(0)
  const enabled = ref(true)
  const Reader = defineComponent({
    setup() {
      useReaderWidgetReport({ bookId: 3, fileId: 30, fileFormat: 'epub', detail, percentage, enabled, ...options })
      return () => h('div')
    },
  })
  return { wrapper: mount(Reader), detail, percentage, enabled }
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

afterEach(() => {
  vi.unstubAllEnvs()
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
  setVisibility('visible')
})

describe('useReaderWidgetReport', () => {
  it('reports the book once its details load, then with its progress on leaving', async () => {
    const plugin = installApp()
    const { wrapper, detail, percentage } = mountReader()
    expect(plugin.update).not.toHaveBeenCalled()

    detail.value = DETAIL
    await nextTick()
    expect(plugin.update).toHaveBeenCalledWith(
      expect.objectContaining({ bookId: 3, progress: null, readRoute: '/read/3/30?format=epub', source: 'reader' }),
    )

    percentage.value = 64
    wrapper.unmount()
    expect(plugin.update).toHaveBeenLastCalledWith(expect.objectContaining({ progress: 0.64 }))
    expect(plugin.update).toHaveBeenCalledTimes(2)
  })

  it('reports again when the app goes to the background', async () => {
    const plugin = installApp()
    const { wrapper, detail, percentage } = mountReader()
    detail.value = DETAIL
    await nextTick()

    percentage.value = 20
    setVisibility('hidden')
    expect(plugin.update).toHaveBeenLastCalledWith(expect.objectContaining({ progress: 0.2 }))
    expect(plugin.update).toHaveBeenCalledTimes(2)

    wrapper.unmount()
    setVisibility('hidden')
    expect(plugin.update).toHaveBeenCalledTimes(3)
  })

  it('reports nothing in peek mode', async () => {
    const plugin = installApp()
    const { wrapper, detail } = mountReader({ enabled: ref(false) })
    detail.value = DETAIL
    await nextTick()
    wrapper.unmount()
    expect(plugin.update).not.toHaveBeenCalled()
  })

  it('reports nothing for an invalid book id', async () => {
    const plugin = installApp()
    const { detail } = mountReader({ bookId: Number.NaN })
    detail.value = DETAIL
    await nextTick()
    expect(plugin.update).not.toHaveBeenCalled()
  })

  it('is inert in a browser', async () => {
    const listen = vi.spyOn(document, 'addEventListener')
    const { wrapper, detail } = mountReader()
    detail.value = DETAIL
    await nextTick()
    wrapper.unmount()
    expect(listen).not.toHaveBeenCalledWith('visibilitychange', expect.any(Function))
    listen.mockRestore()
  })
})
