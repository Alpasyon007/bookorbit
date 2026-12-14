import { computed, ref, shallowRef } from 'vue'
import { api } from '@/lib/api'
import type { NativeJobFailure, NativeJobState, NativeJobStatus, NativeOfflinePlugin, NativeStorageSummary } from '@/features/native/offline-plugin'
import { DownloadFailure, planDownload, runDownload, type DownloadPlan, type Sender } from '../lib/offline-download'
import { offlineCache, offlineSupport, readCachedJson, requestPersistence, storageEstimate, type StorageEstimateSummary } from '../lib/offline-cache'
import { currentInstanceId, isCurrentInstance, nativeOfflineStore, noServerChosen } from '../lib/offline-native'
import {
  deleteDownloadRecord,
  downloadId,
  isInFlight,
  listDownloadRecords,
  onDownloadRecordChange,
  saveDownloadPosition,
  saveDownloadRecord,
  type OfflineDownloadRecord,
  type OfflineFailure,
  type OfflineKind,
  type OfflineStatus,
} from '../lib/offline-records'
import { snapshotMarks } from '../lib/offline-mark-snapshots'
import { positionFrom, positionUrlOf } from '../lib/offline-positions'
import { warmReaderAssets } from '../lib/offline-warm'
import { offlineUserId, signedInOfflineUserId } from '../lib/offline-user'

/** Live counters for the download running now; the stored record is written less often. */
export interface DownloadProgress {
  bytesDone: number
  bytesTotal: number | null
  itemsDone: number
  itemsTotal: number
}

/** Reading files (ebooks, PDFs, comics) and listening files (audiobooks), which can be removed apart. */
export type DownloadGroup = 'reading' | 'listening'

export interface DownloadStorageSummary {
  usedBytes: number
  /** Free space on the device, when known. */
  freeBytes: number | null
  readingBytes: number
  listeningBytes: number
}

const PERSIST_EVERY_MS = 1_500

const records = shallowRef<OfflineDownloadRecord[]>([])
const progress = ref<Record<string, DownloadProgress>>({})
const estimate = ref<StorageEstimateSummary | null>(null)
const nativeStorage = ref<NativeStorageSummary | null>(null)
const persisted = ref<boolean | null>(null)
const loaded = ref(false)

const controllers = new Map<string, AbortController>()
const waiting: string[] = []
const plans = new Map<string, DownloadPlan>()
const finishing = new Set<string>()
const lastSavedAt = new Map<string, number>()
let working = false
let loadPromise: Promise<void> | null = null
let send: Sender = api
let nativeListener: Promise<unknown> | null = null
let resumeWatched = false

export function groupOf(kind: OfflineKind): DownloadGroup {
  return kind === 'audiobook' ? 'listening' : 'reading'
}

function replaceRecord(record: OfflineDownloadRecord) {
  const others = records.value.filter((existing) => existing.id !== record.id)
  records.value = [...others, record]
}

function latest(record: OfflineDownloadRecord): OfflineDownloadRecord {
  return records.value.find((existing) => existing.id === record.id) ?? record
}

async function persist(record: OfflineDownloadRecord) {
  replaceRecord(record)
  lastSavedAt.set(record.id, Date.now())
  await saveDownloadRecord(record)
}

function clearProgress(id: string) {
  if (!(id in progress.value)) return
  const next = { ...progress.value }
  delete next[id]
  progress.value = next
}

async function dropRecord(id: string) {
  await deleteDownloadRecord(id).catch(() => {})
  records.value = records.value.filter((existing) => existing.id !== id)
  clearProgress(id)
  lastSavedAt.delete(id)
}

async function refreshEstimate() {
  const native = nativeOfflineStore()
  if (native) {
    nativeStorage.value = await native.storage().catch(() => null)
    return
  }
  estimate.value = await storageEstimate()
}

onDownloadRecordChange((record) => {
  if (records.value.some((existing) => existing.id === record.id)) replaceRecord(record)
})

/** Notes where the reader is in a book just downloaded, from the position stored with it. */
async function notePositionFromStore(record: OfflineDownloadRecord): Promise<void> {
  const position = positionFrom(record, await readCachedJson<unknown>(positionUrlOf(record)))
  if (position) await saveDownloadPosition(record.kind === 'audiobook' ? { audiobookId: record.bookId } : { fileId: record.fileId }, position)
}

// ── Android app downloads ────────────────────────────────────────────────────

const NATIVE_STATE: Record<Exclude<NativeJobState, 'cancelled'>, OfflineStatus> = {
  queued: 'queued',
  running: 'downloading',
  waiting: 'waiting',
  paused: 'paused',
  complete: 'complete',
  failed: 'failed',
}

const NATIVE_FAILURE: Record<NativeJobFailure, OfflineFailure> = {
  storage: 'quota',
  network: 'network',
  server: 'server',
  auth: 'auth',
  unsupported: 'unsupported',
}

function recordFromStatus(
  record: OfflineDownloadRecord,
  status: NativeJobStatus & { state: Exclude<NativeJobState, 'cancelled'> },
): OfflineDownloadRecord {
  const complete = status.state === 'complete'
  const stored = status.storedBytes || status.bytesDone
  return {
    ...record,
    status: NATIVE_STATE[status.state],
    failure: status.state === 'failed' ? (status.failure ? NATIVE_FAILURE[status.failure] : 'server') : null,
    bytesDone: complete ? stored : status.bytesDone,
    bytesTotal: complete ? stored : (status.bytesTotal ?? record.bytesTotal),
    itemsDone: status.itemsDone,
    itemsTotal: status.itemsTotal || record.itemsTotal,
    instanceId: status.instanceId ?? record.instanceId ?? null,
    completedAt: complete ? (record.completedAt ?? new Date().toISOString()) : null,
  }
}

/** Saves the marks and position of a book the app finished storing. */
async function finishNative(record: OfflineDownloadRecord): Promise<void> {
  if (finishing.has(record.id)) return
  finishing.add(record.id)
  try {
    if (signedInOfflineUserId() !== null) await snapshotMarks(send, record).catch(() => {})
    // Removed while the marks were being saved: nothing to keep.
    const current = records.value.find((existing) => existing.id === record.id)
    if (current) await persist(current)
    await notePositionFromStore(record).catch(() => {})
  } finally {
    finishing.delete(record.id)
    void refreshEstimate()
  }
}

/** Folds a job report from the app into the download's record. */
async function applyNativeStatus(status: NativeJobStatus): Promise<void> {
  const record = records.value.find((existing) => existing.id === status.id)
  if (!record) return
  if (status.state === 'cancelled') {
    await dropRecord(status.id)
    return
  }
  if (status.state === 'running') {
    const live = { bytesDone: status.bytesDone, bytesTotal: status.bytesTotal, itemsDone: status.itemsDone, itemsTotal: status.itemsTotal }
    progress.value = { ...progress.value, [status.id]: live }
  } else {
    clearProgress(status.id)
  }
  const next = recordFromStatus(record, { ...status, state: status.state })
  if (next.status === 'complete' && record.status !== 'complete') {
    replaceRecord(next)
    await finishNative(next)
    return
  }
  const changed = next.status !== record.status || next.failure !== record.failure
  replaceRecord(next)
  if (changed || Date.now() - (lastSavedAt.get(next.id) ?? 0) >= PERSIST_EVERY_MS) {
    lastSavedAt.set(next.id, Date.now())
    await saveDownloadRecord(next).catch(() => {})
  }
  if (changed && next.status === 'failed') void refreshEstimate()
}

/**
 * Lines the records up with the app's own list: a transfer that went on while this page was
 * closed shows where it is now. A download the app no longer holds can be fetched again.
 */
async function reconcileNative(native: NativeOfflinePlugin): Promise<void> {
  let jobs: NativeJobStatus[]
  try {
    jobs = (await native.list()).jobs
  } catch {
    return
  }
  const byId = new Map(jobs.map((job) => [job.id, job]))
  const instanceKnown = currentInstanceId() !== null
  for (const record of records.value.slice()) {
    if (!isCurrentInstance(record)) continue
    const job = byId.get(record.id)
    if (job) await applyNativeStatus(job)
    else if (instanceKnown && record.status !== 'failed') await persist({ ...record, status: 'failed', failure: 'interrupted' }).catch(() => {})
  }
  void refreshEstimate()
}

function watchNative(native: NativeOfflinePlugin) {
  nativeListener ??= Promise.resolve(native.addListener('progress', (status) => void applyNativeStatus(status))).catch(() => {
    nativeListener = null
  })
  if (resumeWatched || typeof document === 'undefined') return
  resumeWatched = true
  // The app keeps downloading while the page sleeps in the background.
  document.addEventListener('visibilitychange', () => {
    const current = nativeOfflineStore()
    if (document.visibilityState === 'visible' && current && !noServerChosen()) void reconcileNative(current)
  })
}

async function enqueueNative(
  native: NativeOfflinePlugin,
  plan: DownloadPlan,
  userId: number,
  previous: OfflineDownloadRecord | undefined,
): Promise<StartResult> {
  const storage = await native.storage().catch(() => null)
  const base: OfflineDownloadRecord = {
    ...newRecord(plan, userId),
    instanceId: currentInstanceId(),
    createdAt: previous?.createdAt ?? new Date().toISOString(),
    progress: previous?.progress ?? null,
    lastReadAt: previous?.lastReadAt ?? null,
  }
  if (storage && plan.bytesTotal !== null && storage.freeBytes < plan.bytesTotal) {
    await persist({ ...base, status: 'failed', failure: 'quota' })
    return 'quota'
  }
  await persist(base)
  try {
    const status = await native.enqueue({
      job: { id: base.id, bookId: plan.bookId, kind: plan.kind, title: plan.title, items: plan.items.map((item) => ({ ...item })) },
    })
    await applyNativeStatus(status)
  } catch {
    await persist({ ...latest(base), status: 'failed', failure: 'server' })
    return 'server'
  }
  void refreshEstimate()
  return 'started'
}

// ── Browser downloads ────────────────────────────────────────────────────────

/** Reads the index once per page. In a browser, a download still marked running belonged to a page that is gone. */
function load(): Promise<void> {
  loadPromise ??= (async () => {
    const native = nativeOfflineStore()
    try {
      const stored = await listDownloadRecords()
      if (native) {
        records.value = stored
        if (!noServerChosen()) {
          watchNative(native)
          await reconcileNative(native)
        }
      } else {
        const restored: OfflineDownloadRecord[] = []
        for (const record of stored) {
          if (isInFlight(record.status) && !controllers.has(record.id)) {
            const interrupted: OfflineDownloadRecord = { ...record, status: 'failed', failure: 'interrupted' }
            await saveDownloadRecord(interrupted)
            restored.push(interrupted)
          } else {
            restored.push(record)
          }
        }
        records.value = restored
      }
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
        record = { ...latest(record), bytesDone: live.bytesDone, itemsDone: live.itemsDone }
        void saveDownloadRecord(record).catch(() => {})
      },
    })
    await snapshotMarks(send, record).catch(() => {})
    await warmReaderAssets(record.kind).catch(() => {})
    await persist({
      ...latest(record),
      status: 'complete',
      failure: null,
      bytesDone: live.bytesDone,
      bytesTotal: live.bytesDone,
      itemsDone: live.itemsDone,
      completedAt: new Date().toISOString(),
    })
    await notePositionFromStore(record).catch(() => {})
  } catch (error) {
    const failure = error instanceof DownloadFailure ? error.reason : 'server'
    if (failure === 'cancelled') {
      await removeCached(record.urls, id)
      await dropRecord(id)
    } else {
      // A full disk keeps nothing; a dropped connection keeps what arrived, so a retry resumes.
      if (failure === 'quota') await removeCached(record.urls, id)
      await persist({
        ...latest(record),
        status: 'failed',
        failure,
        bytesDone: failure === 'quota' ? 0 : live.bytesDone,
        itemsDone: live.itemsDone,
      })
    }
  } finally {
    controllers.delete(id)
    plans.delete(id)
    clearProgress(id)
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

/** Plans a download and puts it in line. The browser fetches one book at a time; the app's service takes it from there. */
async function startDownload(bookId: number, fileId: number): Promise<StartResult> {
  const support = offlineSupport()
  if (support !== 'ok') return support
  const userId = signedInOfflineUserId()
  if (userId === null) return 'signedOut'
  await load()
  const mine = (record: OfflineDownloadRecord) => record.userId === userId && isCurrentInstance(record)
  const existing = records.value.find((record) => record.bookId === bookId && record.fileId === fileId && mine(record))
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
  const previous = records.value.find((record) => record.id === id && mine(record))
  if (previous && previous.status !== 'failed') return 'exists'

  const native = nativeOfflineStore()
  if (native) return enqueueNative(native, plan, userId, previous)

  if (persisted.value !== true) persisted.value = await requestPersistence()
  const estimateNow = await storageEstimate()
  if (estimateNow && plan.bytesTotal !== null && estimateNow.quota - estimateNow.usage < plan.bytesTotal) {
    await persist({ ...newRecord(plan, userId), status: 'failed', failure: 'quota' })
    return 'quota'
  }

  controllers.set(id, controller)
  plans.set(id, plan)
  await persist({
    ...newRecord(plan, userId),
    createdAt: previous?.createdAt ?? new Date().toISOString(),
    progress: previous?.progress ?? null,
    lastReadAt: previous?.lastReadAt ?? null,
  })
  waiting.push(id)
  void work()
  return 'started'
}

/** Stops a running or waiting download and throws away what it stored. */
async function cancelDownload(id: string): Promise<void> {
  const native = nativeOfflineStore()
  if (native) {
    await native.cancel({ id }).catch(() => {})
    await native.remove({ id }).catch(() => {})
    await dropRecord(id)
    void refreshEstimate()
    return
  }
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
  const native = nativeOfflineStore()
  if (native) {
    await native.remove({ id })
  } else {
    controllers.get(id)?.abort()
    await removeCached(record.urls, id)
  }
  await dropRecord(id)
  void refreshEstimate()
}

/** Retries from where it stopped. The app resumes its own job; a browser plans the download again and keeps what arrived. */
async function retryDownload(record: OfflineDownloadRecord): Promise<StartResult> {
  const native = nativeOfflineStore()
  if (native) {
    try {
      await applyNativeStatus(await native.resume({ id: record.id }))
      return 'started'
    } catch {
      // The app no longer holds the job; plan it afresh.
    }
  }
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
      .filter((record) => userId !== null && record.userId === userId && isCurrentInstance(record))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  })
  const storageUsed = computed(() => userRecords.value.reduce((sum, record) => sum + (progress.value[record.id]?.bytesDone ?? record.bytesDone), 0))
  const storage = computed<DownloadStorageSummary>(() => {
    const native = nativeStorage.value
    if (native) {
      const byKind = native.byKind
      const readingBytes = (byKind.ebook ?? 0) + (byKind.pdf ?? 0) + (byKind.comic ?? 0)
      return { usedBytes: native.usedBytes, freeBytes: native.freeBytes, readingBytes, listeningBytes: byKind.audiobook ?? 0 }
    }
    let readingBytes = 0
    let listeningBytes = 0
    for (const record of userRecords.value) {
      const bytes = progress.value[record.id]?.bytesDone ?? record.bytesDone
      if (groupOf(record.kind) === 'listening') listeningBytes += bytes
      else readingBytes += bytes
    }
    const freeBytes = estimate.value ? Math.max(0, estimate.value.quota - estimate.value.usage) : null
    return { usedBytes: readingBytes + listeningBytes, freeBytes, readingBytes, listeningBytes }
  })

  function recordFor(bookId: number, fileId?: number): OfflineDownloadRecord | null {
    return userRecords.value.find((record) => record.bookId === bookId && (fileId === undefined || record.fileId === fileId)) ?? null
  }

  /** Stops every download still coming in. */
  async function cancelAllDownloads(): Promise<void> {
    const incoming = userRecords.value.filter((record) => isInFlight(record.status))
    const native = nativeOfflineStore()
    if (native) {
      await native.cancelAll().catch(() => {})
      for (const record of incoming) {
        await native.remove({ id: record.id }).catch(() => {})
        await dropRecord(record.id)
      }
      void refreshEstimate()
      return
    }
    for (const record of incoming) await cancelDownload(record.id)
  }

  /** Removes every finished or failed download of one group, leaving the other group's files. */
  async function removeGroup(group: DownloadGroup): Promise<void> {
    const targets = userRecords.value.filter((record) => groupOf(record.kind) === group && !isInFlight(record.status))
    for (const record of targets) await deleteDownload(record.id)
  }

  return {
    records: userRecords,
    progress,
    loaded,
    estimate,
    persisted,
    storageUsed,
    storage,
    support: offlineSupport,
    native: nativeOfflineStore() !== null,
    recordFor,
    startDownload,
    cancelDownload,
    cancelAllDownloads,
    deleteDownload,
    removeGroup,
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
  nativeStorage.value = null
  persisted.value = null
  loaded.value = false
  controllers.clear()
  waiting.length = 0
  plans.clear()
  finishing.clear()
  lastSavedAt.clear()
  working = false
  loadPromise = null
  nativeListener = null
  send = sender
}
