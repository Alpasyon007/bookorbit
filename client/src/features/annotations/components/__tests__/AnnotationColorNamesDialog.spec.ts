import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { installNotebookMessages } from '@/features/notebook/__tests__/notebook-i18n'

const mocks = vi.hoisted(() => ({
  load: vi.fn<() => Promise<boolean>>(),
  save: vi.fn<(next: Record<string, string>) => Promise<boolean>>(),
  toast: { success: vi.fn<(message: string) => void>(), error: vi.fn<(message: string) => void>() },
}))
const names = ref<Record<string, string>>({})
const isSaving = ref(false)

vi.mock('../../composables/useAnnotationColorNames', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../composables/useAnnotationColorNames')>()
  return { ...actual, useAnnotationColorNames: () => ({ names, isSaving, load: mocks.load, save: mocks.save }) }
})
vi.mock('vue-sonner', () => ({ toast: mocks.toast }))

import AnnotationColorNamesDialog from '../AnnotationColorNamesDialog.vue'

function mountDialog(extraColors: string[] = []) {
  return mount(AnnotationColorNamesDialog, { props: { open: true, extraColors }, attachTo: document.body })
}

function input(hex: string): HTMLInputElement {
  return document.body.querySelector<HTMLInputElement>(`#color-name-${CSS.escape(hex)}`)!
}

describe('AnnotationColorNamesDialog', () => {
  beforeAll(installNotebookMessages)

  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
    names.value = { '#FACC15': 'Quotes' }
    mocks.load.mockResolvedValue(true)
  })

  it('lists the palette plus colours the highlights use, prefilled with saved names', async () => {
    const wrapper = mountDialog(['#ff3300', '#FACC15'])
    await flushPromises()

    const rows = document.body.querySelectorAll('[data-testid="color-name-rows"] li')
    expect(rows).toHaveLength(11)
    expect(input('#FACC15').value).toBe('Quotes')
    expect(input('#FF3300')).not.toBeNull()
    wrapper.unmount()
  })

  it('saves the edited names and closes', async () => {
    mocks.save.mockResolvedValueOnce(true)
    const wrapper = mountDialog()
    await flushPromises()

    const green = input('#4ADE80')
    green.value = 'Questions'
    green.dispatchEvent(new Event('input'))
    await flushPromises()
    const save = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.includes('Save names'))!
    save.click()
    await flushPromises()

    expect(mocks.save).toHaveBeenCalledWith({ '#FACC15': 'Quotes', '#4ADE80': 'Questions' })
    expect(mocks.toast.success).toHaveBeenCalledWith('Colour names saved')
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })

  it('keeps the dialog open when saving fails', async () => {
    mocks.save.mockResolvedValueOnce(false)
    const wrapper = mountDialog()
    await flushPromises()

    const save = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.includes('Save names'))!
    save.click()
    await flushPromises()

    expect(mocks.toast.error).toHaveBeenCalledWith('Could not save colour names')
    expect(wrapper.emitted('close')).toBeUndefined()
    wrapper.unmount()
  })
})
