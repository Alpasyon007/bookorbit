import { getCurrentInstance, onUnmounted, ref, unref, type MaybeRef } from 'vue'
import type { AudiobookManifestAsset, AudiobookPlaybackState } from '@bookorbit/types'
import { api } from '@/lib/api'
import { createUuid } from '@/lib/uuid'
import { readCachedJson } from '@/features/offline/lib/offline-cache'
import { isNetworkFailure, isOfflineAnswer, isServerUnavailable } from '@/features/offline/lib/offline-network'
import { queueAudioPosition, rememberAudioState } from '@/features/offline/lib/offline-progress'
import { audiobookStateUrl } from '@/features/offline/lib/offline-urls'

const SAVE_THROTTLE_MS = 5_000

export interface AudioProgressOptions {
  trackingEnabled?: MaybeRef<boolean>
  /** False when the app's engine writes the place itself; the starting place still loads. */
  writesEnabled?: MaybeRef<boolean>
  manifestRevision: MaybeRef<string>
  assets?: MaybeRef<Pick<AudiobookManifestAsset, 'assetId' | 'durationMs'>[]>
  onManifestStale?: () => void
}

interface PendingWrite {
  assetId: string
  positionMs: number
  capturedAt: string
  operationId: string
}

export function useAudioProgress(bookId: number, options: AudioProgressOptions) {
  const resumeAssetId = ref<string | null>(null)
  const resumePosition = ref(0)
  const revision = ref(0)
  const loaded = ref(false)
  const trackingEnabled = options.trackingEnabled ?? true
  const writesEnabled = options.writesEnabled ?? true
  const url = audiobookStateUrl(bookId)

  function writes(): boolean {
    return unref(trackingEnabled) && unref(writesEnabled)
  }

  let pending: PendingWrite | null = null
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  let saving = false
  let staleManifestRevision: string | null = null
  /** The last state the server confirmed or answered with, for telling another device's position from ours. */
  const serverState = ref<AudiobookPlaybackState | null>(null)
  /** When this client last captured a position, so a newer one elsewhere can be told apart. */
  let lastCapturedAt = 0

  function applyState(state: AudiobookPlaybackState | null) {
    serverState.value = state
    revision.value = state?.revision ?? 0
    resumeAssetId.value = state?.assetId ?? null
    resumePosition.value = (state?.positionMs ?? 0) / 1000
  }

  async function load() {
    if (!unref(trackingEnabled)) {
      loaded.value = true
      return
    }
    let res: Response
    try {
      res = await api(url)
    } catch (error) {
      // Offline where no service worker answers: the resume point saved with the download, kept current by queued positions.
      const saved = isNetworkFailure(error) ? await readCachedJson<AudiobookPlaybackState>(url) : null
      if (!saved) throw error
      loaded.value = true
      applyState(saved)
      return
    }
    // Mark loaded regardless of response so callers can distinguish
    // "load attempted" from "load not yet called".
    loaded.value = true
    if (!res.ok) return
    const state = (await res.json()) as AudiobookPlaybackState | null
    applyState(state)
    // A downloaded book keeps the newest place heard on any device, for the next time it opens offline.
    if (!isOfflineAnswer(res)) void rememberAudioState(bookId, state).catch(() => {})
  }

  /** Reads the server's position without adopting it, so a newer one from another device can be offered. */
  async function peek(): Promise<AudiobookPlaybackState | null> {
    if (!unref(trackingEnabled)) return null
    try {
      const res = await api(url)
      if (!res.ok) return null
      return (await res.json()) as AudiobookPlaybackState | null
    } catch {
      return null
    }
  }

  /** Takes the server's state as current: our next write builds on it instead of conflicting with it. */
  function adopt(state: AudiobookPlaybackState | null) {
    applyState(state)
  }

  function capturedSince(): number {
    return lastCapturedAt
  }

  function scheduleFlush() {
    if (saveTimer) return
    saveTimer = setTimeout(() => {
      saveTimer = null
      void flushIfDirty()
    }, SAVE_THROTTLE_MS)
  }

  function update(assetId: string, positionSeconds: number) {
    if (!writes()) return
    lastCapturedAt = Date.now()
    pending = {
      assetId,
      positionMs: Math.max(0, Math.round(positionSeconds * 1000)),
      capturedAt: new Date(lastCapturedAt).toISOString(),
      operationId: createUuid(),
    }
    scheduleFlush()
  }

  function settle(write: PendingWrite) {
    if (pending === write) pending = null
  }

  function clampToAsset(write: PendingWrite): number {
    const durationMs = unref(options.assets)?.find((asset) => asset.assetId === write.assetId)?.durationMs
    return typeof durationMs === 'number' ? Math.min(write.positionMs, durationMs) : write.positionMs
  }

  function queueOffline(write: PendingWrite, manifestRevision: string): Promise<boolean> {
    return queueAudioPosition({
      bookId,
      assetId: write.assetId,
      positionMs: clampToAsset(write),
      capturedAt: write.capturedAt,
      operationId: write.operationId,
      manifestRevision,
    })
  }

  async function flushIfDirty(keepalive = false) {
    if (!writes()) return
    const write = pending
    if (write === null || saving) return
    const manifestRevision = unref(options.manifestRevision)
    // A 412 means this manifest is gone; hold the write until the view loads the new one.
    if (manifestRevision === staleManifestRevision) return
    const body = JSON.stringify({
      assetId: write.assetId,
      positionMs: clampToAsset(write),
      capturedAt: write.capturedAt,
      operationId: write.operationId,
      baseRevision: revision.value,
      manifestRevision,
    })
    saving = true
    try {
      const res = await api(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body,
        // Lets a write started as the tab is hidden or closed finish after the page is gone.
        keepalive,
      })
      if (res.ok) {
        const state = (await res.json()) as AudiobookPlaybackState | null
        applyState(state)
        settle(write)
        void rememberAudioState(bookId, state).catch(() => {})
      } else if (res.status === 409) {
        const current = await api(url)
        if (!current.ok) return
        const server = (await current.json()) as AudiobookPlaybackState | null
        applyState(server)
        if (server && Date.parse(server.capturedAt) >= Date.parse(write.capturedAt)) settle(write)
      } else if (res.status === 412) {
        staleManifestRevision = manifestRevision
        options.onManifestStale?.()
      } else if (isServerUnavailable(res.status)) {
        // The app's proxy answers 503 with no server: the position waits on the device like a dropped connection.
        if (await queueOffline(write, manifestRevision)) settle(write)
      } else {
        settle(write)
      }
    } catch (error) {
      // Offline: the device queue sends the position once the server is back. When it cannot hold
      // it, the write stays here and is retried with the same operationId.
      if (isNetworkFailure(error) && (await queueOffline(write, manifestRevision))) settle(write)
    } finally {
      saving = false
      if (pending !== null && unref(options.manifestRevision) !== staleManifestRevision) scheduleFlush()
    }
  }

  function flush(options: { keepalive?: boolean } = {}) {
    if (!writes()) return
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    void flushIfDirty(options.keepalive ?? false)
  }

  /** A place the app's engine saved: the next load hands the engine this revision as its base. */
  function acceptRevision(next: number) {
    if (next > revision.value) revision.value = next
  }

  /** Stops the pending timer; a write still waiting goes out first. */
  function dispose() {
    flush()
  }

  // The app-wide player creates this outside any component, where there is no unmount to flush on.
  if (getCurrentInstance()) onUnmounted(flush)

  return { resumeAssetId, resumePosition, revision, loaded, serverState, load, peek, adopt, capturedSince, update, flush, dispose, acceptRevision }
}
