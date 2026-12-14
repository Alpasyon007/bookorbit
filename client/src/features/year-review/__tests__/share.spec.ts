import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { wrapText } from '../lib/share-card-renderer'
import { NATIVE_IMAGE_SHARE_PLUGIN, shareImage } from '../lib/share-image'

const measure = (value: string) => value.length * 10

describe('wrapText', () => {
  it('wraps words to the width', () => {
    expect(wrapText('one two three four', 90, measure, 3)).toEqual(['one two', 'three', 'four'])
  })

  it('ends the last allowed line with an ellipsis when text is left over', () => {
    const lines = wrapText('one two three four five', 90, measure, 2)
    expect(lines).toHaveLength(2)
    expect(lines[1]!.endsWith('…')).toBe(true)
  })
})

describe('shareImage', () => {
  const blob = new Blob(['png'], { type: 'image/png' })
  const original = { share: navigator.share, canShare: navigator.canShare }

  beforeEach(() => {
    URL.createObjectURL = vi.fn<(obj: Blob) => string>(() => 'blob:card')
    URL.revokeObjectURL = vi.fn<(url: string) => void>()
  })

  afterEach(() => {
    Object.assign(navigator, original)
    delete (window as unknown as { Capacitor?: unknown }).Capacitor
    vi.restoreAllMocks()
  })

  it('uses the share sheet when it takes files', async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>().mockResolvedValue()
    Object.assign(navigator, { share, canShare: () => true })
    await expect(shareImage(blob, { filename: 'card.png', title: 'Card' })).resolves.toBe('shared')
    expect(share.mock.calls[0]![0].files?.[0]?.name).toBe('card.png')
  })

  it('reports a dismissed share sheet as cancelled', async () => {
    Object.assign(navigator, {
      share: vi.fn<(data: ShareData) => Promise<void>>().mockRejectedValue(new DOMException('dismissed', 'AbortError')),
      canShare: () => true,
    })
    await expect(shareImage(blob, { filename: 'card.png', title: 'Card' })).resolves.toBe('cancelled')
  })

  it('downloads the image where files cannot be shared', async () => {
    Object.assign(navigator, { share: undefined, canShare: undefined })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await expect(shareImage(blob, { filename: 'card.png', title: 'Card' })).resolves.toBe('downloaded')
    expect(click).toHaveBeenCalledOnce()
  })

  it('hands the image to the Android shell when it offers a share plugin', async () => {
    const shareNative = vi.fn<(options: { base64: string; filename: string }) => Promise<void>>().mockResolvedValue()
    ;(window as unknown as { Capacitor: unknown }).Capacitor = {
      isNativePlatform: () => true,
      Plugins: { [NATIVE_IMAGE_SHARE_PLUGIN]: { shareImage: shareNative } },
    }
    await expect(shareImage(blob, { filename: 'card.png', title: 'Card' })).resolves.toBe('shared')
    expect(shareNative.mock.calls[0]![0]).toMatchObject({ base64: btoa('png'), filename: 'card.png' })
  })
})
