import { computed, ref, shallowRef } from 'vue'
import { api } from '@/lib/api'
import { DownloadFailure, planDownload, runDownload, type DownloadPlan, type Sender } from '../lib/offline-download'
import { offlineCache, offlineSupport, requestPersistence, storageEstimate, type StorageEstimateSummary } from '../lib/offline-cache'
import {
  deleteDownloadRecord,
  downloadId,
  listDownloadRecords,
  saveDownloadRecord,
  type OfflineDownloadRecord,
  type OfflineFailure,
} from '../lib/offline-records'
import { snapshotMarks } from '../lib/offline-mark-snapshots'
import { warmReaderAssets } from '../lib/offline-warm'
import { offlineUserId, signedInOfflineUserId } from '../lib/offline-user'

/** Live counters for the download running now; the stored record is written less often. */
export interface DownloadProgress {
  bytesDone: number
  bytesTotal: number | null
  itemsDone: number
  itemsTotal: number
}

const PERSIST_EVERY_MS = 1_500

const records = shallowRef<OfflineDownloadRecord[]>([])
const progress = ref<Record<string, DownloadProgress>>({})
const estimate = ref<StorageEstimateSummary | null>(null)
const persisted = ref<boolean | null>(null)
const loaded = ref(false)

const controllers = new Map<string, AbortController>()
const waiting: string[] = []
const plans = new Map<string, DownloadPlan>()
let working = false
let loadPromise: Promise<void> | null = null
let send: Sender = api

function replaceRecord(record: OfflineDownloadRecord) {
  const others = records.value.filter((existing) => existing.id !== record.id)
  records.value = [...others, record]
}

async function persist(record: OfflineDownloadRecord) {
  replaceRecord(record)
  await saveDownloadRecord(record)
}

async function refreshEstimate() {
  estimate.value = await storageEstimate()
}

/** Reads the index once per page. A download still marked running belonged to a page that is gone. */
function load(): Promise<void> {
  loadPromise ??= (async () => {
    try {
      const stored = await listDownloadRecords()
      const restored: OfflineDownloadRecord[] = []
      for (const record of stored) {
        if ((record.status === 'downloading' || record.status === 'queued') && !controllers.has(record.id)) {
          const interrupted: OfflineDownloadRecord = { ...record, status: 'failed', failure: 'interrupted' }
          await saveDownloadRecord(interrupted)
          restored.push(interrupted)
        } else {
          restored.push(record)
        }
      }
      records.value = restored
    } catch {
      records.value = []
    } finally {
      loaded.value = true
    }
    void refreshEstimate()
  })()
  return loadPromise
}

/** Entries another download of the same book still needs, such as the book's details and cover. */
function sharedUrls(exceptId: string): Set<string> {
  return new Set(records.value.filter((record) => record.id !== exceptId).flatMap((record) => record.urls))
}

async function removeCached(urls: readonly string[], exceptId: string) {
  const cache = offlineCache()
  if (!cache) return
  const keep = sharedUrls(exceptId)
  for (const url of urls) {
    if (!keep.has(url)) await cache.delete(url).catch(() => false)
  }
}

function newRecord(plan: DownloadPlan, userId: number): OfflineDownloadRecord {
  return {
    id: downloadId(plan.bookId, plan.fileId),
    userId,
    bookId: plan.bookId,
    fileId: plan.fileId,
    format: plan.format,
    kind: plan.kind,
    title: plan.title,
    authors: plan.authors,
    seriesName: plan.seriesName,
    coverUrl: plan.coverUrl,
    pageSource: plan.pageSource,
    pageCount: plan.pageCount,
    urls: plan.items.map((item) => item.url),
    bytesDone: 0,
    bytesTotal: plan.bytesTotal,
    itemsDone: 0,
    itemsTotal: plan.items.length,
    status: 'queued',
    failure: null,
    createdAt: new Date().toISOString(),
    completedAt: null,
  }
}

async function runOne(id: string) {
  const plan = plans.get(id)
  const initial = records.value.find((record) => record.id === id)
  const controller = controllers.get(id)
  const cache = offlineCache()
  if (!plan || !initial || !controller) return
  if (!cache) {
    await persist({ ...initial, status: 'failed', failure: 'unsupported' })
    return
  }

  const live: DownloadProgress = { bytesDone: 0, bytesTotal: plan.bytesTotal, itemsDone: 0, itemsTotal: plan.items.length }
  progress.value = { ...progress.value, [id]: { ...live } }
  let record: OfflineDownloadRecord = { ...initial, status: 'downloading', failure: null, bytesDone: 0, itemsDone: 0 }
  await persist(record)
  let lastPersist = Date.now()

  try {
    await runDownload(plan.items, {
      send,
      cache,
      signal: controller.signal,
      onProgress: (step) => {
        live.bytesDone += step.bytes
        live.itemsDone += step.items
        progress.value = { ...progress.value, [id]: { ...live } }
        if (Date.now() - lastPersist < PERSIST_EVERY_MS) return
        lastPersist = Date.now()
        record = { ...record, bytesDone: live.bytesDone, itemsDone: live.itemsDone }
        void saveDownloadRecord(record).catch(() => {})
      },
    })
    await snapshotMarks(send, record).catch(() => {})
    await warmReaderAssets(record.kind).catch(() => {})
    await persist({
      ...record,
      status: 'complete',
      failure: null,
      bytesDone: live.bytesDone,
      bytesTotal: live.bytesDone,
      itemsDone: live.itemsDone,
      completedAt: new Date().toISOString(),
    })
  } catch (error) {
    const failure = error instanceof DownloadFailure ? error.reason : 'server'
    if (failure === 'cancelled') {
      await removeCached(record.urls, id)
      await deleteDownloadRecord(id).catch(() => {})
      records.value = records.value.filter((existing) => existing.id !== id)
    } else {
      // A full disk keeps nothing; a dropped connection keeps what arrived, so a retry resumes.
      if (failure === 'quota') await removeCached(record.urls, id)
      await persist({ ...record, status: 'failed', failure, bytesDone: failure === 'quota' ? 0 : live.bytesDone, itemsDone: live.itemsDone })
    }
  } finally {
    controllers.delete(id)
    plans.delete(id)
    const next = { ...progress.value }
    delete next[id]
    progress.value = next
    void refreshEstimate()
  }
}

async function work() {
  if (working) return
  working = true
  try {
    while (waiting.length > 0) await runOne(waiting.shift()!)
  } finally {
    working = false
  }
}

export type StartResult = 'started' | 'exists' | 'unsupported' | 'insecure' | 'signedOut' | OfflineFailure

/** Plans a download and puts it in line; one book downloads at a time. */
async function startDownload(bookId: number, fileId: number): Promise<StartResult> {
  const support = offlineSupport()
  if (support !== 'ok') return support
  const userId = signedInOfflineUserId()
  if (userId === null) return 'signedOut'
  await load()
  const existing = records.value.find((record) => record.bookId === bookId && record.fileId === fileId && record.userId === userId)
  if (existing && (existing.status !== 'failed' || controllers.has(existing.id))) return 'exists'

  const controller = new AbortController()
  let plan: DownloadPlan
  try {
    plan = await planDownload(send, bookId, fileId, controller.signal)
  } catch (error) {
    return error instanceof DownloadFailure && error.reason !== 'cancelled' ? error.reason : 'network'
  }
  const id = downloadId(plan.bookId, plan.fileId)
  if (controllers.has(id)) return 'exists'
  const previous = records.value.find((record) => record.id === id && record.userId === userId)
  if (previous?.status === 'complete') return 'exists'

  if (persisted.value !== true) persisted.value = await requestPersistence()
  const estimateNow = await storageEstimate()
  if (estimateNow && plan.bytesTotal !== null && estimateNow.quota - estimateNow.usage < plan.bytesTotal) {
    await persist({ ...newRecord(plan, userId), status: 'failed', failure: 'quota' })
    return 'quota'
  }

  controllers.set(id, controller)
  plans.set(id, plan)
  await persist({ ...newRecord(plan, userId), createdAt: previous?.createdAt ?? new Date().toISOString() })
  waiting.push(id)
  void work()
  return 'started'
}

/** Stops a running or waiting download and throws away what it stored. */
async function cancelDownload(id: string): Promise<void> {
  const controller = controllers.get(id)
  const queuedAt = waiting.indexOf(id)
  if (queuedAt >= 0) waiting.splice(queuedAt, 1)
  if (controller && queuedAt < 0) {
    controller.abort()
    return
  }
  controllers.delete(id)
  plans.delete(id)
  await deleteDownload(id)
}

async function deleteDownload(id: string): Promise<void> {
  const record = records.value.find((existing) => existing.id === id)
  if (!record) return
  controllers.get(id)?.abort()
  await removeCached(record.urls, id)
  await deleteDownloadRecord(id)
  records.value = records.value.filter((existing) => existing.id !== id)
  void refreshEstimate()
}

function retryDownload(record: OfflineDownloadRecord): Promise<StartResult> {
  return startDownload(record.bookId, record.fileId)
}

/**
 * The device's downloads: start, follow, cancel and delete them, and how much space they take.
 * State is shared by every caller, so the book page and the Downloads page agree.
 */
export function useOfflineDownloads() {
  void load()
  const userRecords = computed(() => {
    const userId = offlineUserId()
    return records.value
      .filter((record) => userId !== null && record.userId === userId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  })
  const storageUsed = computed(() => userRecords.value.reduce((sum, record) => sum + (progress.value[record.id]?.bytesDone ?? record.bytesDone), 0))

  function recordFor(bookId: number, fileId?: number): OfflineDownloadRecord | null {
    return userRecords.value.find((record) => record.bookId === bookId && (fileId === undefined || record.fileId === fileId)) ?? null
  }

  return {
    records: userRecords,
    progress,
    loaded,
    estimate,
    persisted,
    storageUsed,
    support: offlineSupport,
    recordFor,
    startDownload,
    cancelDownload,
    deleteDownload,
    retryDownload,
    refreshEstimate,
    reload: () => {
      loadPromise = null
      return load()
    },
  }
}

/** Resets the shared state and swaps the request function; for tests only. */
export function resetOfflineDownloadsForTests(sender: Sender = api): void {
  records.value = []
  progress.value = {}
  estimate.value = null
  persisted.value = null
  loaded.value = false
  controllers.clear()
  waiting.length = 0
  plans.clear()
  working = false
  loadPromise = null
  send = sender
}
