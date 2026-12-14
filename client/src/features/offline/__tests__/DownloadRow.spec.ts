import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'

vi.mock('../composables/useOfflineCover', async () => {
  const { ref } = await import('vue')
  return { useOfflineCover: () => ref(null) }
})

import DownloadRow from '../components/DownloadRow.vue'
import type { OfflineDownloadRecord } from '../lib/offline-records'

const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: {} } })

function record(overrides: Partial<OfflineDownloadRecord> = {}): OfflineDownloadRecord {
  return {
    id: '5:9',
    userId: 7,
    bookId: 5,
    fileId: 9,
    format: 'epub',
    kind: 'ebook',
    title: 'Dune',
    authors: ['Frank Herbert'],
    seriesName: null,
    coverUrl: null,
    pageSource: null,
    pageCount: null,
    urls: [],
    bytesDone: 2048,
    bytesTotal: 4096,
    itemsDone: 1,
    itemsTotal: 2,
    status: 'complete',
    failure: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    completedAt: null,
    ...overrides,
  }
}

function mountRow(props: { record: OfflineDownloadRecord; progress?: unknown }) {
  return mount(DownloadRow, { props: props as never, global: { plugins: [i18n] } })
}

describe('DownloadRow', () => {
  it('opens and removes a finished download', async () => {
    const wrapper = mountRow({ record: record() })

    expect(wrapper.text()).toContain('Dune')
    expect(wrapper.text()).toContain('Frank Herbert')
    const buttons = wrapper.findAll('button')
    await buttons[0]!.trigger('click')
    await buttons[buttons.length - 1]!.trigger('click')

    expect(wrapper.emitted('open')?.[0]).toEqual([record()])
    expect(wrapper.emitted('remove')?.[0]).toEqual([record()])
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)
  })

  it('shows live progress and cancels a running download', async () => {
    const running = record({ status: 'downloading' })
    const wrapper = mountRow({ record: running, progress: { bytesDone: 3072, bytesTotal: 4096, itemsDone: 1, itemsTotal: 2 } })

    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('75')
    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('cancel')?.[0]).toEqual([running])
  })

  it('offers a retry after a failure, except for a format that cannot work offline', async () => {
    const failed = mountRow({ record: record({ status: 'failed', failure: 'network' }) })
    await failed.findAll('button')[0]!.trigger('click')
    expect(failed.emitted('retry')).toHaveLength(1)
    expect(failed.text()).toContain('bookorbitpp.offline.failure.network')

    const unsupported = mountRow({ record: record({ status: 'failed', failure: 'unsupported' }) })
    expect(unsupported.findAll('button')).toHaveLength(1)
  })
})
