import { ref } from 'vue'
import { UPLOAD_SUPPORTED_FORMATS } from '@bookorbit/types'
import { isNativeApp, nativePlugin } from './platform'

/** The Android shell's plugin for files shared into the app or opened with it. */
export const SHARED_FILES_PLUGIN = 'BookOrbitSharedFiles'

export interface SharedFile {
  id: string
  /** content:// URI; read through `Capacitor.convertFileSrc`. */
  uri: string
  name: string
  mimeType: string
  /** Bytes, when the sending app said. */
  size?: number
}

interface ListenerHandle {
  remove(): Promise<void> | void
}

interface SharedFilesPlugin {
  getPending(): Promise<{ files?: unknown }>
  release(options: { ids?: string[] }): Promise<void>
  addListener(event: 'filesReceived', listener: (event: { files?: unknown }) => void): Promise<ListenerHandle> | ListenerHandle
}

interface CapacitorFileSource {
  convertFileSrc?: (path: string) => string
}

const SUPPORTED: readonly string[] = UPLOAD_SUPPORTED_FORMATS

function sharedFilesPlugin(): SharedFilesPlugin | undefined {
  return isNativeApp() ? nativePlugin<SharedFilesPlugin>(SHARED_FILES_PLUGIN) : undefined
}

export function sharedFileExtension(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase()
}

export function isSupportedSharedFile(file: SharedFile): boolean {
  return SUPPORTED.includes(sharedFileExtension(file.name))
}

export type SharedFileProblem = 'unsupported' | 'tooLarge'

/** Why a shared file cannot be uploaded, checked before its bytes are read. */
export function sharedFileProblem(file: SharedFile, limitBytes: number): SharedFileProblem | null {
  if (!isSupportedSharedFile(file)) return 'unsupported'
  if (file.size !== undefined && file.size > limitBytes) return 'tooLarge'
  return null
}

export function parseSharedFiles(raw: unknown): SharedFile[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null) return []
    const record = entry as Record<string, unknown>
    if (typeof record.id !== 'string' || typeof record.uri !== 'string' || typeof record.name !== 'string') return []
    const file: SharedFile = {
      id: record.id,
      uri: record.uri,
      name: record.name,
      mimeType: typeof record.mimeType === 'string' ? record.mimeType : 'application/octet-stream',
    }
    if (typeof record.size === 'number' && Number.isFinite(record.size) && record.size >= 0) file.size = record.size
    return [file]
  })
}

/** The URL the shell serves a shared file's bytes at, on the page's own origin. */
export function sharedFileUrl(file: SharedFile): string {
  const capacitor = (window as unknown as { Capacitor?: CapacitorFileSource }).Capacitor
  if (typeof capacitor?.convertFileSrc !== 'function') throw new Error('The app cannot read shared files')
  return capacitor.convertFileSrc(file.uri)
}

/**
 * Books, comics and audiobooks other apps shared into the Android shell, waiting to be uploaded.
 * In a browser it stays empty.
 */
export function useSharedFiles() {
  const files = ref<SharedFile[]>([])
  let handle: ListenerHandle | undefined
  let stopped = false

  function add(incoming: SharedFile[]) {
    const known = new Set(files.value.map((file) => file.id))
    const fresh = incoming.filter((file) => !known.has(file.id))
    if (fresh.length) files.value = [...files.value, ...fresh]
  }

  /** Listens for new shares and picks up any that arrived before the page did. */
  async function start(): Promise<void> {
    const plugin = sharedFilesPlugin()
    if (!plugin) return
    stopped = false
    try {
      const listening = await Promise.resolve(plugin.addListener('filesReceived', (event) => add(parseSharedFiles(event?.files))))
      if (stopped) void Promise.resolve(listening.remove())
      else handle = listening
      add(parseSharedFiles((await plugin.getPending()).files))
    } catch {
      // An older shell without the plugin's methods: nothing to offer.
    }
  }

  function stop() {
    stopped = true
    if (handle) void Promise.resolve(handle.remove())
    handle = undefined
  }

  /** The file's bytes as a `File` the upload flow can take. */
  async function readFile(file: SharedFile): Promise<File> {
    const response = await fetch(sharedFileUrl(file))
    if (!response.ok) throw new Error(`Reading ${file.name} failed with status ${response.status}`)
    const blob = await response.blob()
    const type = file.mimeType === 'application/octet-stream' ? blob.type : file.mimeType
    return new File([blob], file.name, { type })
  }

  /** Reads the files one after another, so only one large file is in flight at a time. */
  async function readAll(targets: SharedFile[]): Promise<{ ready: File[]; failed: SharedFile[] }> {
    const ready: File[] = []
    const failed: SharedFile[] = []
    for (const file of targets) {
      try {
        ready.push(await readFile(file))
      } catch {
        failed.push(file)
      }
    }
    return { ready, failed }
  }

  /** Forgets the given files, or all of them, here and in the shell. */
  async function release(ids?: string[]): Promise<void> {
    const dropping = new Set(ids ?? files.value.map((file) => file.id))
    files.value = files.value.filter((file) => !dropping.has(file.id))
    try {
      await sharedFilesPlugin()?.release({ ids: [...dropping] })
    } catch {
      // The shell forgets them when the app restarts anyway.
    }
  }

  return { files, start, stop, readFile, readAll, release }
}
