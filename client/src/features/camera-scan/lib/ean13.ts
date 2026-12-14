/** One byte of brightness per pixel, row by row. */
export interface LuminanceImage {
  data: Uint8Array
  width: number
  height: number
}

/** Space and bar widths, in modules, of each digit's L code. A G code is the same widths reversed; an R code starts with a bar. */
const L_WIDTHS: readonly (readonly number[])[] = [
  [3, 2, 1, 1],
  [2, 2, 2, 1],
  [2, 1, 2, 2],
  [1, 4, 1, 1],
  [1, 1, 3, 2],
  [1, 2, 3, 1],
  [1, 1, 1, 4],
  [1, 3, 1, 2],
  [1, 2, 1, 3],
  [3, 1, 1, 2],
]
const G_WIDTHS = L_WIDTHS.map((widths) => [...widths].reverse())
/** The leading digit is never drawn: it is which of the six left digits use G codes, first digit in the top bit. */
const LEADING_DIGIT_PARITY = [0x00, 0x0b, 0x0d, 0x0e, 0x13, 0x19, 0x1c, 0x15, 0x16, 0x1a]
const EDGE_GUARD = [1, 1, 1]
const MIDDLE_GUARD = [1, 1, 1, 1, 1]
/** Runs from the start guard to the end guard: 3 + 6 * 4 + 5 + 6 * 4 + 3. */
const SYMBOL_RUNS = 59
const MAX_AVERAGE_VARIANCE = 0.48
const MAX_ELEMENT_VARIANCE = 0.7
/** A line whose darkest and lightest pixels are closer than this holds no printed bars. */
const MIN_CONTRAST = 40
/** Lines read on each axis, spread over the middle of the picture. */
const LINES_PER_AXIS = 24

/**
 * How far the runs at `start` are from `pattern`, as the average error per module, or Infinity when
 * one run is too far off. The scale comes from the runs themselves, so a barcode of any size reads.
 */
function patternVariance(runs: readonly number[], start: number, pattern: readonly number[]): number {
  let total = 0
  let modules = 0
  for (let index = 0; index < pattern.length; index += 1) {
    total += runs[start + index] ?? 0
    modules += pattern[index] ?? 0
  }
  if (total === 0) return Infinity
  const unit = total / modules
  let variance = 0
  for (let index = 0; index < pattern.length; index += 1) {
    const difference = Math.abs((runs[start + index] ?? 0) - (pattern[index] ?? 0) * unit)
    if (difference > MAX_ELEMENT_VARIANCE * unit) return Infinity
    variance += difference
  }
  return variance / total
}

function bestDigit(runs: readonly number[], start: number, sets: readonly (readonly (readonly number[])[])[]): { digit: number; set: number } | null {
  let best = MAX_AVERAGE_VARIANCE
  let found: { digit: number; set: number } | null = null
  sets.forEach((set, setIndex) => {
    set.forEach((pattern, digit) => {
      const variance = patternVariance(runs, start, pattern)
      if (variance < best) {
        best = variance
        found = { digit, set: setIndex }
      }
    })
  })
  return found
}

export function hasValidEanChecksum(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false
  let sum = 0
  for (let index = 0; index < 13; index += 1) sum += Number(code[index]) * (index % 2 === 0 ? 1 : 3)
  return sum % 10 === 0
}

/** The 13 digits whose first left digit's runs start at `at`, or null when the runs are not a whole EAN-13. */
function decodeSymbol(runs: readonly number[], at: number): string | null {
  const digits: number[] = []
  let parity = 0
  for (let index = 0; index < 6; index += 1) {
    const match = bestDigit(runs, at + index * 4, [L_WIDTHS, G_WIDTHS])
    if (!match) return null
    digits.push(match.digit)
    if (match.set === 1) parity |= 1 << (5 - index)
  }
  const leading = LEADING_DIGIT_PARITY.indexOf(parity)
  if (leading < 0) return null

  const middle = at + 24
  if (patternVariance(runs, middle, MIDDLE_GUARD) >= MAX_AVERAGE_VARIANCE) return null
  for (let index = 0; index < 6; index += 1) {
    const match = bestDigit(runs, middle + 5 + index * 4, [L_WIDTHS])
    if (!match) return null
    digits.push(match.digit)
  }
  if (patternVariance(runs, middle + 29, EDGE_GUARD) >= MAX_AVERAGE_VARIANCE) return null

  const code = `${leading}${digits.join('')}`
  return hasValidEanChecksum(code) ? code : null
}

function decodeRuns(runs: readonly number[], firstDark: boolean): string | null {
  for (let start = 1; start + SYMBOL_RUNS <= runs.length; start += 1) {
    const dark = (start % 2 === 0) === firstDark
    if (!dark) continue
    const guardWidth = (runs[start] ?? 0) + (runs[start + 1] ?? 0) + (runs[start + 2] ?? 0)
    // The light margin before the start guard is what keeps a run of text from reading as a guard.
    if ((runs[start - 1] ?? 0) < guardWidth) continue
    if (patternVariance(runs, start, EDGE_GUARD) >= MAX_AVERAGE_VARIANCE) continue
    const code = decodeSymbol(runs, start + 3)
    if (code) return code
  }
  return null
}

/** Light and dark run widths along a line, thresholded halfway between its dark and light ends. */
export function lineRuns(values: ArrayLike<number>): { runs: number[]; firstDark: boolean } | null {
  const length = values.length
  if (length === 0) return null
  const histogram = new Uint32Array(256)
  for (let index = 0; index < length; index += 1) {
    const bucket = values[index] ?? 0
    histogram[bucket] = (histogram[bucket] ?? 0) + 1
  }
  const low = percentile(histogram, length * 0.05)
  const high = percentile(histogram, length * 0.95)
  if (high - low < MIN_CONTRAST) return null

  const threshold = (low + high) / 2
  const runs: number[] = []
  const firstDark = (values[0] ?? 0) < threshold
  let dark = firstDark
  let width = 0
  for (let index = 0; index < length; index += 1) {
    const pixelDark = (values[index] ?? 0) < threshold
    if (pixelDark === dark) {
      width += 1
    } else {
      runs.push(width)
      dark = pixelDark
      width = 1
    }
  }
  runs.push(width)
  return { runs, firstDark }
}

function percentile(histogram: Uint32Array, rank: number): number {
  let seen = 0
  for (let value = 0; value < histogram.length; value += 1) {
    seen += histogram[value] ?? 0
    if (seen >= rank) return value
  }
  return 255
}

/** Reads one line in both directions, so a barcode photographed upside down reads too. */
export function decodeLine(values: ArrayLike<number>): string | null {
  const line = lineRuns(values)
  if (!line) return null
  const forward = decodeRuns(line.runs, line.firstDark)
  if (forward) return forward
  const lastDark = line.runs.length % 2 === 1 ? line.firstDark : !line.firstDark
  return decodeRuns([...line.runs].reverse(), lastDark)
}

/** Line positions from the middle outwards, where a centred barcode is most likely to be. */
function scanOrder(size: number): number[] {
  const middle = Math.floor(size / 2)
  const step = Math.max(1, Math.floor((size * 0.8) / LINES_PER_AXIS))
  const order = [middle]
  for (let offset = step; order.length < LINES_PER_AXIS && offset < size / 2; offset += step) {
    order.push(middle - offset)
    if (middle + offset < size) order.push(middle + offset)
  }
  return order
}

/**
 * The EAN-13 a picture shows, read along rows and then along columns, so the barcode can lie either
 * way. Null when no line reads as a whole symbol with a valid check digit.
 */
export function decodeEan13(image: LuminanceImage): string | null {
  const { data, width, height } = image
  for (const y of scanOrder(height)) {
    const code = decodeLine(data.subarray(y * width, (y + 1) * width))
    if (code) return code
  }
  const column = new Uint8Array(height)
  for (const x of scanOrder(width)) {
    for (let y = 0; y < height; y += 1) column[y] = data[y * width + x] ?? 0
    const code = decodeLine(column)
    if (code) return code
  }
  return null
}

export function toLuminance(rgba: Uint8ClampedArray, width: number, height: number): LuminanceImage {
  const data = new Uint8Array(width * height)
  for (let pixel = 0, offset = 0; pixel < data.length; pixel += 1, offset += 4) {
    data[pixel] = ((rgba[offset] ?? 0) * 77 + (rgba[offset + 1] ?? 0) * 150 + (rgba[offset + 2] ?? 0) * 29) >> 8
  }
  return { data, width, height }
}
