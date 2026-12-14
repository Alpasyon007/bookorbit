import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import type { VisualMatch } from '@bookorbit/types'
import { useCoverScan } from './useCoverScan'
import { resetScanCapabilities, useScanCapabilities } from './useScanCapabilities'

type AnyFn = (...args: unknown[]) => unknown

const mocks = vi.hoisted(() => ({
  drawPhoto: vi.fn<AnyFn>(),
  encodeJpeg: vi.fn<AnyFn>(),
  findIsbn: vi.fn<() => Promise<string | null>>(),
  recognizeText: vi.fn<() => Promise<string[] | null>>(),
  visualMatch: vi.fn<AnyFn>(),
  visionScan: vi.fn<AnyFn>(),
  fetchPhotoScansEnabled: vi.fn<() => Promise<boolean>>(),
}))

vi.mock('../lib/photo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/photo')>()),
  drawPhoto: mocks.drawPhoto,
  encodeJpeg: mocks.encodeJpeg,
}))
vi.mock('../lib/barcode', () => ({ findIsbn: mocks.findIsbn }))
vi.mock('../lib/textRecognition', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/textRecognition')>()),
  recognizeText: mocks.recognizeText,
}))
vi.mock('../api/cameraScanApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/cameraScanApi')>()),
  visualMatch: mocks.visualMatch,
  visionScan: mocks.visionScan,
  fetchPhotoScansEnabled: mocks.fetchPhotoScansEnabled,
}))

const match = { book: { id: 3, title: 'Dune' }, confidence: 0.9, matchedBy: 'isbn', highlightCount: 0 } as unknown as VisualMatch

function setup() {
  return effectScope().run(() => useCoverScan())!
}

beforeEach(async () => {
  vi.clearAllMocks()
  resetScanCapabilities()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn<() => string>(() => 'blob:preview'), revokeObjectURL: vi.fn<() => void>() }))
  mocks.drawPhoto.mockResolvedValue({ width: 10, height: 10 })
  mocks.encodeJpeg.mockResolvedValue({ blob: new Blob(['x']), base64: 'QUJD' })
  mocks.findIsbn.mockResolvedValue(null)
  mocks.recognizeText.mockResolvedValue(null)
  mocks.fetchPhotoScansEnabled.mockResolvedValue(true)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useCoverScan', () => {
  it('matches a barcode in the photo without asking the AI model', async () => {
    mocks.findIsbn.mockResolvedValue('9780441013593')
    mocks.visualMatch.mockResolvedValue({ matches: [match], author: null })
    const scan = setup()
    await scan.scan(new Blob(['photo']))
    expect(mocks.visualMatch).toHaveBeenCalledWith({ lines: [], isbn: '9780441013593' }, expect.any(AbortSignal))
    expect(mocks.visionScan).not.toHaveBeenCalled()
    expect(scan.result.value).toEqual({ matches: [match], title: null, author: null, isbn: '9780441013593' })
    expect(scan.previewUrl.value).toBe('blob:preview')
  })

  it('asks the AI model when the device reads nothing, and keeps what it read for a request', async () => {
    mocks.visionScan.mockResolvedValue({
      kind: 'cover',
      books: [{ id: '0', title: 'The Dispossessed', author: 'Ursula K. Le Guin', box: null, matches: [] }],
    })
    const scan = setup()
    await scan.scan(new Blob(['photo']))
    expect(mocks.visionScan).toHaveBeenCalledWith({ kind: 'cover', image: 'QUJD' }, expect.any(AbortSignal))
    expect(scan.phase.value).toBe('done')
    expect(scan.result.value).toEqual({ matches: [], title: 'The Dispossessed', author: 'Ursula K. Le Guin', isbn: null })
  })

  it('says photo scans are off when the device read nothing and the server has no AI model', async () => {
    mocks.fetchPhotoScansEnabled.mockResolvedValue(false)
    await useScanCapabilities().load()
    const scan = setup()
    await scan.scan(new Blob(['photo']))
    expect(mocks.visionScan).not.toHaveBeenCalled()
    expect(scan.phase.value).toBe('failed')
    expect(scan.failure.value).toBe('photoScansOff')
  })

  it('reports a photo the device could not decode', async () => {
    const { PhotoUnreadableError } = await import('../lib/photo')
    mocks.drawPhoto.mockRejectedValue(new PhotoUnreadableError())
    const scan = setup()
    await scan.scan(new Blob(['not an image']))
    expect(scan.failure.value).toBe('photoInvalid')
  })
})
