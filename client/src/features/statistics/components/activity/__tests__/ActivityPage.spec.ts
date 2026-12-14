import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { i18n } from '@/i18n'
import { compileIcuCatalog } from '@/i18n/icu'
import { bookorbitpp } from '@/locales/en.json'
const messages = { bookorbitpp }

const apiMock = vi.hoisted(() => vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))

vi.mock('vue-echarts', () => ({
  default: { name: 'VChart', props: ['option'], emits: ['click'], template: '<div class="vchart" />' },
}))

vi.mock('@/stores/theme', () => ({
  useThemeStore: () => ({ appearanceKey: 'test', resolvedTheme: 'light' }),
}))

vi.mock('@/features/auth/composables/useAuth', async () => {
  const { ref } = await import('vue')
  return { useAuth: () => ({ user: ref({ id: 1, settings: { timezone: 'UTC' } }) }) }
})

import ActivityPage from '../ActivityPage.vue'

function respond(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response
}

function calendarDays(year: number) {
  return [
    {
      day: `${year}-03-04`,
      totalSeconds: 5400,
      readingSeconds: 5400,
      listeningSeconds: 0,
      sessionsCount: 2,
      bySource: { bookorbit: 5400, ios: 0, watchos: 0, android: 0, koreader: 0, kobo: 0 },
    },
  ]
}

function routeTo(url: string): string {
  if (url.includes('activity-calendar/')) return 'calendar'
  if (url.includes('activity-days/')) return 'day'
  if (url.includes('session-patterns')) return 'sessions'
  if (url.includes('completion-speed')) return 'speed'
  return 'other'
}

let router: Router

async function mountPage(path = '/statistics/activity') {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/statistics/activity', name: 'statistics-activity', component: ActivityPage },
      { path: '/statistics', name: 'statistics', component: { template: '<div />' } },
      { path: '/book/:bookId', name: 'book-detail', component: { template: '<div />' } },
    ],
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(ActivityPage, { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('ActivityPage', () => {
  beforeAll(() => {
    i18n.global.mergeLocaleMessage('en', compileIcuCatalog(messages, 'en'))
  })

  beforeEach(() => {
    apiMock.mockReset()
    apiMock.mockImplementation(async (input) => {
      const url = String(input)
      switch (routeTo(url)) {
        case 'calendar': {
          const year = Number(/activity-calendar\/(\d{4})/.exec(url)![1])
          return respond({ year, availableYears: [2025, 2026], days: calendarDays(year) })
        }
        case 'day':
          return respond({ day: '2026-03-04', timezone: 'UTC', totals: calendarDays(2026)[0], sessions: [] })
        case 'sessions':
          return respond({ windowDays: 365, sampleCount: 0, durationBuckets: [], weeks: [] })
        default:
          return respond({ windowDays: 1825, sampleCount: 0, availableFormats: [], buckets: [] })
      }
    })
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('loads the current year and the first detail tab only', async () => {
    const wrapper = await mountPage()
    const seen = apiMock.mock.calls.map(([url]) => routeTo(String(url)))
    expect(seen).toContain('calendar')
    expect(seen).toContain('sessions')
    expect(seen).not.toContain('speed')
    expect(wrapper.text()).toContain('Busiest days')
    wrapper.unmount()
  })

  it('switches the year through the query string', async () => {
    const wrapper = await mountPage()
    await wrapper.find('select').setValue('2025')
    await flushPromises()
    expect(router.currentRoute.value.query.year).toBe('2025')
    expect(apiMock.mock.calls.some(([url]) => String(url).includes('activity-calendar/2025'))).toBe(true)
    wrapper.unmount()
  })

  it('opens a day from the busiest days list', async () => {
    const wrapper = await mountPage()
    const busiest = wrapper.findAll('button').find((button) => button.text().includes('1h 30m'))
    await busiest!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.day).toMatch(/^\d{4}-03-04$/)
    expect(apiMock.mock.calls.some(([url]) => String(url).includes('activity-days/'))).toBe(true)
    wrapper.unmount()
  })

  it('moves between detail tabs with the arrow keys', async () => {
    const wrapper = await mountPage()
    const tabs = wrapper.findAll('[role="tab"]')
    await tabs[0]!.trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('speed')
    expect(apiMock.mock.calls.some(([url]) => routeTo(String(url)) === 'speed')).toBe(true)
    wrapper.unmount()
  })
})
