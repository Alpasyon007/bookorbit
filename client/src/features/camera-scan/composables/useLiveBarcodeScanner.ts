import { onScopeDispose, ref, type Ref } from 'vue'
import { findIsbn } from '../lib/barcode'
import { fitWithin } from '../lib/photo'

export type LiveCameraState = 'idle' | 'starting' | 'scanning' | 'denied' | 'unavailable'

/** Four frames a second finds a steady barcode quickly without keeping a phone's CPU busy. */
const FRAME_INTERVAL_MS = 250
const FRAME_LONG_EDGE = 1280

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop()
}

/**
 * The back camera in a <video>, read for a book barcode a few times a second until one is found.
 * Every start and stop opens a new session, so a camera that answers after the screen moved on is
 * closed again instead of being left running.
 */
export function useLiveBarcodeScanner(video: Ref<HTMLVideoElement | null>, onIsbn: (isbn: string) => void) {
  const state = ref<LiveCameraState>('idle')
  let stream: MediaStream | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let frame: HTMLCanvasElement | null = null
  let session = 0

  function stop(): void {
    session += 1
    if (timer) clearTimeout(timer)
    timer = null
    if (stream) stopTracks(stream)
    stream = null
    if (video.value) video.value.srcObject = null
    state.value = 'idle'
  }

  async function start(): Promise<void> {
    stop()
    const current = session
    // Absent outside a secure context, which a self-hosted server on plain HTTP is.
    if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
      state.value = 'unavailable'
      return
    }
    state.value = 'starting'
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      })
      if (current !== session || !video.value) {
        stopTracks(media)
        return
      }
      stream = media
      video.value.srcObject = media
      await video.value.play()
      if (current !== session) return
      state.value = 'scanning'
      schedule(current)
    } catch (reason) {
      if (current !== session) return
      stop()
      const denied = reason instanceof DOMException && (reason.name === 'NotAllowedError' || reason.name === 'SecurityError')
      state.value = denied ? 'denied' : 'unavailable'
    }
  }

  function schedule(current: number): void {
    timer = setTimeout(() => void tick(current), FRAME_INTERVAL_MS)
  }

  function grab(element: HTMLVideoElement): HTMLCanvasElement | null {
    if (!element.videoWidth || !element.videoHeight) return null
    const size = fitWithin(element.videoWidth, element.videoHeight, FRAME_LONG_EDGE)
    frame ??= document.createElement('canvas')
    if (frame.width !== size.width || frame.height !== size.height) {
      frame.width = size.width
      frame.height = size.height
    }
    const context = frame.getContext('2d', { willReadFrequently: true })
    if (!context) return null
    context.drawImage(element, 0, 0, size.width, size.height)
    return frame
  }

  async function tick(current: number): Promise<void> {
    timer = null
    if (current !== session) return
    const canvas = video.value ? grab(video.value) : null
    const isbn = canvas ? await findIsbn(canvas).catch(() => null) : null
    if (current !== session) return
    if (isbn) {
      stop()
      onIsbn(isbn)
      return
    }
    schedule(current)
  }

  onScopeDispose(stop)

  return { state, start, stop }
}
