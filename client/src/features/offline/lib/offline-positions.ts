import type { AudiobookPlaybackState, ReadingProgressListResponse } from '@bookorbit/types'
import { api } from '@/lib/api'
import { writeCachedJson } from './offline-cache'
import { isNetworkFailure, isOfflineAnswer } from './offline-network'
import { isCurrentInstance, noServerChosen } from './offline-native'
import { listQueuedOps, type QueuedOp } from './offline-queue'
import { listDownloadRecords, saveDownloadPosition, type DownloadPosition, type OfflineDownloadRecord } from './offline-records'
import { signedInOfflineUserId } from './offline-user'
import { audiobookStateUrl, fileProgressUrl } from './offline-urls'

type Sender = (path: string, init?: RequestInit) => Promise<Response>

const PULL_EVERY_MS = 5 * 60_000
const CONCURRENCY = 4

let lastPullAt = 0
let running: Promise<number> | null = null

export function positionUrlOf(record: Pick<OfflineDownloadRecord, 'kind' | 'bookId' | 'fileId'>): string {
  return record.kind === 'audiobook' ? audiobookStateUrl(record.bookId) : fileProgressUrl(record.fileId)
}

/** The position a stored progress or playback-state answer describes. */
export function positionFrom(record: Pick<OfflineDownloadRecord, 'kind'>, body: unknown): DownloadPosition | null {
  if (!body || typeof body !== 'object') return null
  if (record.kind === 'audiobook') {
    const state = body as Partial<AudiobookPlaybackState>
    return typeof state.capturedAt === 'string' ? { progress: state.percentage ?? null, at: state.capturedAt } : null
  }
  const entry = (body as Partial<ReadingProgressListResponse>).items?.[0]
  return entry ? { progress: entry.percentage, at: entry.updatedAt } : null
}

/** A position written on this device and not sent yet is newer than anything the server has. */
function hasUnsentPosition(record: OfflineDownloadRecord, pending: readonly QueuedOp[]): boolean {
  return pending.some(({ op }) =>
    record.kind === 'audiobook' ? op.type === 'audio-position' && op.bookId === record.bookId : op.type === 'progress' && op.fileId === record.fileId,
  )
}

type PullOutcome = 'updated' | 'skipped' | 'unreachable'

async function pullOne(send: Sender, record: OfflineDownloadRecord): Promise<PullOutcome> {
  const url = positionUrlOf(record)
  let response: Response
  try {
    response = await send(url)
  } catch (error) {
    return isNetworkFailure(error) ? 'unreachable' : 'skipped'
  }
  if (isOfflineAnswer(response)) return 'unreachable'
  if (!response.ok) return 'skipped'
  const body: unknown = await response.json().catch(() => null)
  const position = positionFrom(record, body)
  if (!position) return 'skipped'
  await writeCachedJson(url, body).catch(() => {})
  await saveDownloadPosition(record.kind === 'audiobook' ? { audiobookId: record.bookId } : { fileId: record.fileId }, position)
  return 'updated'
}

async function runPull(send: Sender): Promise<number> {
  const userId = signedInOfflineUserId()
  if (userId === null || noServerChosen()) return 0
  let records: OfflineDownloadRecord[]
  let pending: QueuedOp[]
  try {
    ;[records, pending] = await Promise.all([listDownloadRecords(), listQueuedOps(userId)])
  } catch {
    return 0
  }
  const due = records.filter(
    (record) => record.userId === userId && record.status === 'complete' && isCurrentInstance(record) && !hasUnsentPosition(record, pending),
  )
  let next = 0
  let updated = 0
  let unreachable = false
  const worker = async () => {
    while (!unreachable && next < due.length) {
      const outcome = await pullOne(send, due[next++]!)
      if (outcome === 'updated') updated += 1
      else if (outcome === 'unreachable') unreachable = true
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, due.length) }, worker))
  return updated
}

/**
 * Brings the positions saved with downloaded books up to date with the server, so a book read
 * further on another device opens there here, even offline later. A position still waiting to be
 * sent from this device is newer and is left alone. Runs at most every few minutes unless `force`.
 */
export function pullDownloadedPositions(options: { force?: boolean; send?: Sender } = {}): Promise<number> {
  if (running) return running
  if (!options.force && Date.now() - lastPullAt < PULL_EVERY_MS) return Promise.resolve(0)
  lastPullAt = Date.now()
  running = runPull(options.send ?? api).finally(() => {
    running = null
  })
  return running
}

/** For tests only. */
export function resetPositionPullForTests(): void {
  lastPullAt = 0
  running = null
}
