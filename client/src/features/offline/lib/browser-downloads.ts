import { nativeOfflineStore } from './offline-native'
import { deleteDownloadRecord, listDownloadRecords } from './offline-records'

/** The caches a browser filled while the web client still kept downloads, up to 3.13.0-custom.1. */
const RETIRED_CACHES = ['bookorbit-offline-v1', 'foliate-assets', 'reader-wasm']

/**
 * Frees what a browser stored while it could still download books. Only the Android app does now, so
 * nothing in the web client could open or remove those copies. Reading changes still waiting to be
 * sent are kept apart and stay.
 */
export async function clearBrowserDownloads(): Promise<void> {
  if (nativeOfflineStore()) return
  if (typeof caches !== 'undefined') await Promise.all(RETIRED_CACHES.map((name) => caches.delete(name).catch(() => false)))
  const records = await listDownloadRecords().catch(() => [])
  await Promise.all(records.map((record) => deleteDownloadRecord(record.id).catch(() => {})))
}
