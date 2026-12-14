import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMock = vi.hoisted(() => vi.fn<(...args: [RequestInfo | URL, RequestInit?]) => Promise<unknown>>())
const session = vi.hoisted(() => ({ token: null as string | null }))

vi.mock('@/lib/api', () => ({ api: apiMock, getAccessToken: () => session.token }))

function tokenFor(sub: number): string {
  const payload = btoa(JSON.stringify({ sub })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  return `header.${payload}.signature`
}

function response(body: unknown, ok = true): Pick<Response, 'json' | 'ok'> {
  return { ok, json: vi.fn<() => Promise<unknown>>().mockResolvedValue(body) }
}

async function fresh() {
  vi.resetModules()
  const module = await import('../useAnnotationColorNames')
  return { ...module, names: module.useAnnotationColorNames() }
}

const translate = (key: string) => `t:${key}`

describe('useAnnotationColorNames', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    session.token = tokenFor(7)
  })

  it('loads the saved names once, keyed by uppercase hex', async () => {
    apiMock.mockResolvedValueOnce(response({ settings: { names: { '#facc15': 'Quotes', bad: 'x' } } }))
    const { names } = await fresh()

    await expect(names.load()).resolves.toBe(true)
    await names.load()

    expect(apiMock).toHaveBeenCalledTimes(1)
    expect(apiMock).toHaveBeenCalledWith('/api/v1/user-preferences/annotation-colors')
    expect(names.names.value).toEqual({ '#FACC15': 'Quotes' })
    expect(names.customName('#facc15')).toBe('Quotes')
  })

  it('loads afresh for another account and not at all without a session', async () => {
    apiMock.mockResolvedValueOnce(response({ settings: { names: { '#FACC15': 'Quotes' } } }))
    apiMock.mockResolvedValueOnce(response({ settings: { names: {} } }))
    const { names } = await fresh()
    await names.load()

    session.token = tokenFor(8)
    await names.load()
    expect(apiMock).toHaveBeenCalledTimes(2)
    expect(names.names.value).toEqual({})

    session.token = null
    await expect(names.load()).resolves.toBe(false)
    expect(apiMock).toHaveBeenCalledTimes(2)
  })

  it('names a colour by the reader first, the palette second and the hex last', async () => {
    apiMock.mockResolvedValueOnce(response({ settings: { names: { '#FACC15': 'Quotes' } } }))
    const { names } = await fresh()
    await names.load()

    expect(names.displayName('#FACC15', translate)).toBe('Quotes')
    expect(names.displayName('#4ADE80', translate)).toBe('t:annotations.colors.green')
    expect(names.displayName('#123456', translate)).toBe('#123456')
  })

  it('saves trimmed names and drops blank ones', async () => {
    apiMock.mockResolvedValueOnce(response({ settings: { names: {} } }))
    apiMock.mockResolvedValueOnce(response(null))
    const { names } = await fresh()
    await names.load()

    await expect(names.save({ '#4ade80': '  Questions ', '#FACC15': '   ' })).resolves.toBe(true)

    const [url, init] = apiMock.mock.calls.at(-1)!
    expect(url).toBe('/api/v1/user-preferences/annotation-colors')
    expect(init?.method).toBe('PUT')
    expect(JSON.parse(String(init?.body))).toEqual({ settings: { names: { '#4ADE80': 'Questions' } } })
    expect(names.names.value).toEqual({ '#4ADE80': 'Questions' })
  })

  it('puts the previous names back when the save is refused', async () => {
    apiMock.mockResolvedValueOnce(response({ settings: { names: { '#FACC15': 'Quotes' } } }))
    apiMock.mockResolvedValueOnce(response({ message: 'bad' }, false))
    const { names } = await fresh()
    await names.load()

    await expect(names.save({ '#FACC15': 'Other' })).resolves.toBe(false)

    expect(names.names.value).toEqual({ '#FACC15': 'Quotes' })
  })

  it('normalizes names without the composable', async () => {
    const { normalizeColorNames, colorNameKey } = await fresh()

    expect(colorNameKey(' #abcdef ')).toBe('#ABCDEF')
    expect(colorNameKey('red')).toBeNull()
    expect(normalizeColorNames({ '#abcdef': 'x'.repeat(60) })['#ABCDEF']).toHaveLength(40)
  })
})
