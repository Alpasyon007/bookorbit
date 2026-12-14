import { describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { mount, RouterLinkStub } from '@vue/test-utils'
import CameraScanHubView from './CameraScanHubView.vue'

type AnyFn = (...args: unknown[]) => unknown

const state = vi.hoisted(() => ({ photoScansOff: false, load: vi.fn<AnyFn>() }))

vi.mock('../composables/useScanCapabilities', () => ({
  useScanCapabilities: () => ({ photoScansOff: computed(() => state.photoScansOff), load: state.load, deviceReadsText: true, liveCamera: true }),
}))

function mountHub() {
  return mount(CameraScanHubView, { global: { stubs: { RouterLink: RouterLinkStub, PageTitleRow: true } } })
}

describe('CameraScanHubView', () => {
  it('offers the four modes and asks the server whether photo scans are on', () => {
    const wrapper = mountHub()
    const targets = wrapper.findAllComponents(RouterLinkStub).map((link) => (link.props('to') as { name: string }).name)
    expect(targets).toEqual(['camera-scan-page', 'camera-scan-cover', 'camera-scan-shelf', 'camera-scan-barcode'])
    expect(state.load).toHaveBeenCalled()
  })

  it('notes the limits of the cover and shelf modes when photo scans are off', () => {
    state.photoScansOff = true
    const notes = mountHub()
      .findAll('a span span.pt-1')
      .map((note) => note.text())
    expect(notes).toHaveLength(2)
  })
})
