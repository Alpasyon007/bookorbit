import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import type { QuietSelectionPlugin } from '../quietSelection'

type QuietSelectionModule = typeof import('../quietSelection')
let quietSelection: QuietSelectionModule

function installApp(plugin: QuietSelectionPlugin) {
  ;(window as unknown as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { BookOrbitSelection: plugin } }
}

function quietPlugin() {
  return { setQuiet: vi.fn<QuietSelectionPlugin['setQuiet']>().mockResolvedValue(undefined) }
}

function mountReader() {
  return mount(
    defineComponent({
      setup() {
        quietSelection.useQuietTextSelection()
        return () => h('div')
      },
    }),
  )
}

function addField(html: string): HTMLElement {
  const holder = document.createElement('div')
  holder.innerHTML = html
  document.body.appendChild(holder)
  return holder.firstElementChild as HTMLElement
}

async function settle() {
  await Promise.resolve()
  await nextTick()
}

beforeEach(async () => {
  vi.resetModules()
  quietSelection = await import('../quietSelection')
})

afterEach(() => {
  delete (window as unknown as { Capacitor?: unknown }).Capacitor
  document.body.innerHTML = ''
})

describe('useQuietTextSelection', () => {
  it('quiets the system toolbar while a reader is open and restores it when the last one closes', async () => {
    const plugin = quietPlugin()
    installApp(plugin)

    const first = mountReader()
    const second = mountReader()
    expect(plugin.setQuiet.mock.calls).toEqual([[{ quiet: true }]])

    first.unmount()
    expect(plugin.setQuiet).toHaveBeenCalledTimes(1)
    second.unmount()
    expect(plugin.setQuiet.mock.calls.at(-1)).toEqual([{ quiet: false }])
  })

  it('gives a focused text field the toolbar back, for Paste', async () => {
    const plugin = quietPlugin()
    installApp(plugin)
    const wrapper = mountReader()
    const note = addField('<textarea></textarea>')

    note.focus()
    await settle()
    expect(plugin.setQuiet.mock.calls.at(-1)).toEqual([{ quiet: false }])

    note.blur()
    await settle()
    expect(plugin.setQuiet.mock.calls.at(-1)).toEqual([{ quiet: true }])
    wrapper.unmount()
  })

  it('stays quiet while a slider or switch has focus', async () => {
    const plugin = quietPlugin()
    installApp(plugin)
    const wrapper = mountReader()
    const slider = addField('<input type="range" />')

    slider.focus()
    await settle()
    expect(plugin.setQuiet.mock.calls).toEqual([[{ quiet: true }]])
    wrapper.unmount()
  })

  it('does nothing in a browser', () => {
    const wrapper = mountReader()
    expect(() => wrapper.unmount()).not.toThrow()
  })
})
