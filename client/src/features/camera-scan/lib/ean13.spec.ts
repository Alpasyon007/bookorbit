import { describe, expect, it } from 'vitest'
import { decodeEan13, decodeLine, hasValidEanChecksum, toLuminance } from './ean13'

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
const R = L.map((code) => [...code].map((bit) => (bit === '1' ? '0' : '1')).join(''))
const G = R.map((code) => [...code].reverse().join(''))
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']

/** The symbol's modules, 1 for a bar, with an 11-module light margin on each side. */
function modules(code: string): string {
  const digits = [...code].map(Number)
  const parity = PARITY[digits[0]!]!
  const left = digits
    .slice(1, 7)
    .map((digit, index) => (parity[index] === 'G' ? G[digit] : L[digit]))
    .join('')
  const right = digits
    .slice(7)
    .map((digit) => R[digit])
    .join('')
  const quiet = '0'.repeat(11)
  return `${quiet}101${left}01010${right}101${quiet}`
}

/** One line of pixels drawing the symbol at `scale` pixels per module, sampled so fractional scales blur edges. */
function renderLine(code: string, scale: number, noise = 0): number[] {
  const bits = modules(code)
  const width = Math.round(bits.length * scale) + 40
  const line: number[] = []
  let seed = 7
  for (let x = 0; x < width; x += 1) {
    const module = Math.floor((x - 20) / scale)
    const bar = module >= 0 && module < bits.length && bits[module] === '1'
    seed = (seed * 1103515245 + 12345) % 2147483648
    const jitter = noise ? Math.round(((seed / 2147483648) * 2 - 1) * noise) : 0
    line.push(Math.min(255, Math.max(0, (bar ? 30 : 225) + jitter)))
  }
  return line
}

function image(rows: number[][]): { data: Uint8Array; width: number; height: number } {
  const width = rows[0]!.length
  return { data: Uint8Array.from(rows.flat()), width, height: rows.length }
}

describe('hasValidEanChecksum', () => {
  it('accepts a correct check digit and refuses a wrong one', () => {
    expect(hasValidEanChecksum('9780306406157')).toBe(true)
    expect(hasValidEanChecksum('9780306406158')).toBe(false)
    expect(hasValidEanChecksum('978030640615')).toBe(false)
  })
})

describe('decodeLine', () => {
  it.each(['9780306406157', '9781861972712', '9798886451740', '4006381333931'])('reads %s at a whole scale', (code) => {
    expect(decodeLine(renderLine(code, 3))).toBe(code)
  })

  it('reads a fractional scale with noise', () => {
    expect(decodeLine(renderLine('9780306406157', 2.6, 25))).toBe('9780306406157')
  })

  it('reads a symbol drawn backwards', () => {
    expect(decodeLine(renderLine('9781861972712', 3).reverse())).toBe('9781861972712')
  })

  it('finds nothing on a blank or low-contrast line', () => {
    expect(decodeLine(Array.from({ length: 400 }, () => 200))).toBeNull()
    expect(decodeLine(renderLine('9780306406157', 3).map((value) => 120 + Math.round(value / 20)))).toBeNull()
  })
})

describe('decodeEan13', () => {
  it('reads horizontal bars across rows', () => {
    const line = renderLine('9780306406157', 3)
    const blank = line.map(() => 230)
    const rows = Array.from({ length: 40 }, (_, y) => (y > 10 && y < 30 ? line : blank))
    expect(decodeEan13(image(rows))).toBe('9780306406157')
  })

  it('reads a barcode turned on its side down the columns', () => {
    const line = renderLine('9781861972712', 2)
    const rows = line.map((value) => Array.from({ length: 30 }, () => value))
    expect(decodeEan13(image(rows))).toBe('9781861972712')
  })
})

describe('toLuminance', () => {
  it('weights red, green and blue into one byte per pixel', () => {
    const rgba = Uint8ClampedArray.from([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255])
    expect(Array.from(toLuminance(rgba, 3, 1).data)).toEqual([255, 0, 76])
  })
})
