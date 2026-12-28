import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RequestResearchOptions } from '@bookorbit/types'

const api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()
vi.mock('@/lib/api', () => ({ api: (...args: [string, RequestInit?]) => api(...args) }))

import RequestResearchDialog from '../components/RequestResearchDialog.vue'
import { resetResearchOptions } from '../composables/useRequestResearch'

const OPTIONS_URL = '/api/v1/book-request-research/options'

function respond(body: unknown) {
  return Promise.resolve({ ok: true, json: () => Promise.resolve(body) } as Response)
}

function answerWith(overrides: Partial<RequestResearchOptions> = {}) {
  const options: RequestResearchOptions = {
    autoGrabMinScore: 80,
    lowestMinScore: 50,
    profileActive: { ebook: false, audiobook: false },
    ...overrides,
  }
  api.mockImplementation(() => respond(options))
}

/** The dialog renders through a portal; in place, its content can be read and clicked like any other. */
const STUBS = { DialogPortal: { template: '<div><slot /></div>' } }

type Props = InstanceType<typeof RequestResearchDialog>['$props']

async function render(props: Partial<Props> = {}) {
  const wrapper = mount(RequestResearchDialog, { props: { open: true, count: 1, ...props }, global: { stubs: STUBS } })
  await flushPromises()
  return wrapper
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)!
}

function choices(wrapper: VueWrapper): string[] {
  return wrapper.findAll('select option').map((option) => option.text())
}

function profileBox(wrapper: VueWrapper) {
  return wrapper.find('input[type="checkbox"]')
}

async function confirmed(wrapper: VueWrapper) {
  await button(wrapper, 'Search again').trigger('click')
  return wrapper.emitted('confirm')?.at(-1)?.[0]
}

beforeEach(() => {
  api.mockReset()
  resetResearchOptions()
})

describe('RequestResearchDialog', () => {
  it('says what will happen, for one request and for a selection', async () => {
    answerWith()
    const one = await render()
    expect(one.text()).toContain('Search again for this request?')
    expect(one.text()).toContain('BookOrbit searches every enabled source again and sends the best release that fits what was asked for')

    const many = await render({ count: 3 })
    expect(many.text()).toContain('Search again for 3 requests?')
  })

  it('offers the usual floor first, then the lower ones down to the lowest', async () => {
    answerWith()
    const wrapper = await render()

    expect(choices(wrapper)).toEqual(['80 (usual)', '75', '70', '65', '60', '55', '50'])
    expect((wrapper.get('select').element as HTMLSelectElement).value).toBe('80')
    // The select is named by its visible label.
    const label = wrapper.findAll('label').find((item) => item.text() === 'Minimum score')!
    expect(label.attributes('for')).toBe(wrapper.get('select').attributes('id'))
  })

  it('sends no floor when the usual one is left selected', async () => {
    answerWith()
    const wrapper = await render()

    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(await confirmed(wrapper)).toEqual({})
  })

  it('warns about a lower floor and sends it', async () => {
    answerWith()
    const wrapper = await render()

    await wrapper.get('select').setValue('60')

    const warning = wrapper.get('[role="status"]')
    expect(warning.text()).toBe('A lower score is a looser match, so check what arrives.')
    expect(wrapper.get('select').attributes('aria-describedby')).toBe(warning.attributes('id'))
    expect(await confirmed(wrapper)).toEqual({ minScore: 60 })
  })

  it('goes back to sending no floor when the usual one is chosen again', async () => {
    answerWith()
    const wrapper = await render()

    await wrapper.get('select').setValue('55')
    await wrapper.get('select').setValue('80')

    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(await confirmed(wrapper)).toEqual({})
  })

  it('offers to ignore the release profile only where a searched medium has one', async () => {
    answerWith({ profileActive: { ebook: false, audiobook: true } })

    expect(profileBox(await render({ mediaKinds: ['ebook'] })).exists()).toBe(false)
    expect(profileBox(await render({ mediaKinds: ['audiobook'] })).exists()).toBe(true)
    expect(profileBox(await render({ mediaKinds: ['ebook', 'audiobook'] })).exists()).toBe(true)
    // With no media named, any medium that has a profile is enough.
    expect(profileBox(await render()).exists()).toBe(true)
  })

  it('never offers it on an instance with no release profile', async () => {
    answerWith()
    const wrapper = await render({ mediaKinds: ['ebook', 'audiobook'] })

    expect(profileBox(wrapper).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('release profile')
  })

  it('sends the profile flag only when the box is ticked', async () => {
    answerWith({ profileActive: { ebook: true, audiobook: true } })
    const wrapper = await render({ mediaKinds: ['ebook'] })

    expect(wrapper.text()).toContain('Include releases outside the release profile')
    expect(await confirmed(wrapper)).toEqual({})

    await profileBox(wrapper).setValue(true)
    await wrapper.get('select').setValue('65')
    expect(await confirmed(wrapper)).toEqual({ minScore: 65, ignoreProfile: true })
  })

  it('shows no choices and searches at the usual floor while the options are unknown', async () => {
    api.mockImplementation(() => respond({ id: 7, status: 'approved' }))
    const wrapper = await render()

    expect(wrapper.find('select').exists()).toBe(false)
    expect(profileBox(wrapper).exists()).toBe(false)
    expect(await confirmed(wrapper)).toEqual({})
  })

  it('stays usable when the options cannot be read at all', async () => {
    api.mockImplementation(() => Promise.reject(new Error('offline')))
    const wrapper = await render()

    expect(wrapper.find('select').exists()).toBe(false)
    expect(await confirmed(wrapper)).toEqual({})
  })

  it('reads the options again each time it opens, and starts from the usual choices', async () => {
    answerWith({ profileActive: { ebook: true, audiobook: false } })
    const wrapper = await render({ open: false })
    expect(api).not.toHaveBeenCalled()

    await wrapper.setProps({ open: true })
    await flushPromises()
    expect(api.mock.calls.map(([input]) => input)).toEqual([OPTIONS_URL])

    await wrapper.get('select').setValue('50')
    await profileBox(wrapper).setValue(true)
    expect(await confirmed(wrapper)).toEqual({ minScore: 50, ignoreProfile: true })

    // The instance floor was changed while the dialog was shut.
    answerWith({ autoGrabMinScore: 70, profileActive: { ebook: true, audiobook: false } })
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await flushPromises()

    expect(api).toHaveBeenCalledTimes(2)
    expect(choices(wrapper)).toEqual(['70 (usual)', '65', '60', '55', '50'])
    expect((wrapper.get('select').element as HTMLSelectElement).value).toBe('70')
    expect((profileBox(wrapper).element as HTMLInputElement).checked).toBe(false)
    expect(await confirmed(wrapper)).toEqual({})
  })

  it('lets the person go back without searching', async () => {
    answerWith()
    const wrapper = await render()

    await button(wrapper, 'Go back').trigger('click')

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('holds its fields and both buttons while the search is being started', async () => {
    answerWith({ profileActive: { ebook: true, audiobook: true } })
    const wrapper = await render({ busy: true })

    expect(wrapper.get('select').attributes('disabled')).toBeDefined()
    expect(profileBox(wrapper).attributes('disabled')).toBeDefined()
    expect(button(wrapper, 'Search again').attributes('disabled')).toBeDefined()
    expect(button(wrapper, 'Go back').attributes('disabled')).toBeDefined()
  })
})
