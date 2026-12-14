import type { YearReviewCardContent } from './year-review-content'

export const SHARE_CARD_WIDTH = 1080
export const SHARE_CARD_HEIGHT = 1920

const PAD = 96
const INNER = SHARE_CARD_WIDTH - PAD * 2
const FOOTER_Y = SHARE_CARD_HEIGHT - 110
const IMAGE_TIMEOUT_MS = 2500

export interface ShareCardPalette {
  background: string
  foreground: string
  muted: string
  accent: string
  card: string
  border: string
}

export interface ShareCardInput {
  content: YearReviewCardContent
  header: string
  footer: string
  /** Cover or portrait URLs on this server, in the order the card lists them. */
  imageUrls: string[]
  fontFamily: string
}

/** Greedy word wrap; the last line ends in an ellipsis when the text runs past `maxLines`. */
export function wrapText(text: string, maxWidth: number, measure: (value: string) => number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (measure(candidate) <= maxWidth || !line) {
      line = candidate
      continue
    }
    lines.push(line)
    line = word
    if (lines.length === maxLines) break
  }
  if (lines.length < maxLines && line) lines.push(line)
  else if (line) {
    let last = lines[maxLines - 1]!
    while (last.length > 1 && measure(`${last}…`) > maxWidth) last = last.slice(0, -1)
    lines[maxLines - 1] = `${last.trimEnd()}…`
  }
  return lines
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image()
    const timer = setTimeout(() => resolve(null), IMAGE_TIMEOUT_MS)
    image.decoding = 'async'
    image.onload = () => {
      clearTimeout(timer)
      resolve(image)
    }
    image.onerror = () => {
      clearTimeout(timer)
      resolve(null)
    }
    image.src = url
  })
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawImageCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, w: number, h: number, r: number): void {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight)
  const sw = w / scale
  const sh = h / scale
  ctx.save()
  roundRect(ctx, x, y, w, h, r)
  ctx.clip()
  ctx.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, x, y, w, h)
  ctx.restore()
}

class Painter {
  y = 0

  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly palette: ShareCardPalette,
    readonly fontFamily: string,
  ) {}

  font(size: number, weight = 400, style = 'normal'): void {
    this.ctx.font = `${style} ${weight} ${size}px ${this.fontFamily}`
  }

  text(value: string, size: number, options: { weight?: number; color?: string; maxLines?: number; lineHeight?: number; style?: string } = {}): void {
    const { weight = 400, color = this.palette.foreground, maxLines = 3, lineHeight = 1.2, style = 'normal' } = options
    this.font(size, weight, style)
    this.ctx.fillStyle = color
    this.ctx.textBaseline = 'top'
    for (const line of wrapText(value, INNER, (s) => this.ctx.measureText(s).width, maxLines)) {
      if (this.y + size > FOOTER_Y - 40) return
      this.ctx.fillText(line, PAD, this.y)
      this.y += size * lineHeight
    }
  }

  /** Shrinks a headline until its longest word fits, so a long title never runs off the edge. */
  headline(value: string): void {
    let size = 168
    this.font(size, 800)
    const longest = value.split(/\s+/).reduce((max, word) => Math.max(max, this.ctx.measureText(word).width), 0)
    while (size > 72 && longest * (size / 168) > INNER) size -= 8
    this.text(value, size, { weight: 800, maxLines: 2, lineHeight: 1.05 })
  }

  gap(amount: number): void {
    this.y += amount
  }
}

function drawStats(p: Painter, stats: YearReviewCardContent['stats']): void {
  const { ctx, palette } = p
  const columns = 2
  const gap = 24
  const width = (INNER - gap) / columns
  const height = 150
  stats.slice(0, 6).forEach((item, index) => {
    const x = PAD + (index % columns) * (width + gap)
    const y = p.y + Math.floor(index / columns) * (height + gap)
    if (y + height > FOOTER_Y - 40) return
    ctx.fillStyle = palette.card
    roundRect(ctx, x, y, width, height, 28)
    ctx.fill()
    ctx.strokeStyle = palette.border
    ctx.lineWidth = 2
    ctx.stroke()
    p.font(30, 500)
    ctx.fillStyle = palette.muted
    ctx.fillText(wrapText(item.label, width - 56, (s) => ctx.measureText(s).width, 1)[0] ?? '', x + 28, y + 28)
    p.font(46, 700)
    ctx.fillStyle = palette.foreground
    ctx.fillText(wrapText(item.value, width - 56, (s) => ctx.measureText(s).width, 1)[0] ?? '', x + 28, y + 76)
  })
  p.y += Math.ceil(Math.min(stats.length, 6) / columns) * (height + gap)
}

function drawBars(p: Painter, values: number[], highlight: number | null): void {
  const { ctx, palette } = p
  const height = 320
  const max = Math.max(1, ...values)
  const gap = values.length > 12 ? 8 : 18
  const width = (INNER - gap * (values.length - 1)) / values.length
  values.forEach((value, index) => {
    const h = Math.max(6, (value / max) * height)
    ctx.globalAlpha = highlight === null || highlight === index ? 1 : 0.4
    ctx.fillStyle = palette.accent
    roundRect(ctx, PAD + index * (width + gap), p.y + height - h, width, h, Math.min(12, width / 2))
    ctx.fill()
  })
  ctx.globalAlpha = 1
  p.y += height + 48
}

function drawProgress(p: Painter, fraction: number): void {
  const { ctx, palette } = p
  ctx.fillStyle = palette.card
  roundRect(ctx, PAD, p.y, INNER, 44, 22)
  ctx.fill()
  ctx.fillStyle = palette.accent
  roundRect(ctx, PAD, p.y, Math.max(44, INNER * fraction), 44, 22)
  ctx.fill()
  p.y += 44 + 56
}

function drawCovers(p: Painter, images: Array<HTMLImageElement | null>): void {
  const loaded = images.filter((image): image is HTMLImageElement => image !== null).slice(0, 6)
  if (!loaded.length) return
  const gap = 20
  const width = Math.min(220, (INNER - gap * (loaded.length - 1)) / loaded.length)
  const height = width * 1.5
  loaded.forEach((image, index) => drawImageCover(p.ctx, image, PAD + index * (width + gap), p.y, width, height, 14))
  p.y += height + 56
}

function drawRanking(p: Painter, items: Array<{ label: string; detail: string; share: number }>): void {
  const { ctx, palette } = p
  items.slice(0, 5).forEach((item, index) => {
    if (p.y + 96 > FOOTER_Y - 40) return
    ctx.fillStyle = palette.card
    roundRect(ctx, PAD, p.y, INNER, 96, 24)
    ctx.fill()
    ctx.globalAlpha = 0.35
    ctx.fillStyle = palette.accent
    roundRect(ctx, PAD, p.y, Math.max(48, INNER * item.share), 96, 24)
    ctx.fill()
    ctx.globalAlpha = 1
    p.font(36, 700)
    ctx.fillStyle = palette.foreground
    ctx.textBaseline = 'middle'
    const label = wrapText(`${index + 1}. ${item.label}`, INNER - 300, (s) => ctx.measureText(s).width, 1)[0] ?? ''
    ctx.fillText(label, PAD + 32, p.y + 48)
    p.font(32, 500)
    ctx.fillStyle = palette.muted
    ctx.textAlign = 'right'
    ctx.fillText(item.detail, PAD + INNER - 32, p.y + 48)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    p.y += 96 + 18
  })
  p.y += 38
}

function paint(ctx: CanvasRenderingContext2D, input: ShareCardInput, palette: ShareCardPalette, images: Array<HTMLImageElement | null>): void {
  const { content } = input
  ctx.fillStyle = palette.background
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT)
  const glow = ctx.createRadialGradient(SHARE_CARD_WIDTH / 2, 0, 0, SHARE_CARD_WIDTH / 2, 0, SHARE_CARD_HEIGHT * 0.75)
  glow.addColorStop(0, palette.accent)
  glow.addColorStop(1, palette.background)
  ctx.globalAlpha = 0.45
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT)
  ctx.globalAlpha = 1

  const p = new Painter(ctx, palette, input.fontFamily)
  p.y = 130
  p.text(input.header.toUpperCase(), 30, { weight: 600, color: palette.muted, maxLines: 1 })
  p.gap(90)
  p.text(content.eyebrow.toUpperCase(), 40, { weight: 700, color: palette.accent, maxLines: 2 })
  p.gap(24)
  if (content.value) {
    p.headline(content.value)
    p.gap(24)
  }
  p.text(content.title, 60, { weight: 650, maxLines: 4 })
  if (content.caption) {
    p.gap(18)
    p.text(content.caption, 40, { color: palette.muted, maxLines: 3, lineHeight: 1.3 })
  }
  p.gap(64)

  const visual = content.visual
  if (visual?.kind === 'bars') drawBars(p, visual.values, visual.highlight)
  else if (visual?.kind === 'progress') drawProgress(p, visual.fraction)
  else if (visual?.kind === 'covers') drawCovers(p, images)
  else if (visual?.kind === 'ranking') drawRanking(p, visual.items)
  else if (visual?.kind === 'quote') {
    p.text(`“${visual.text}”`, 54, { weight: 500, style: 'italic', maxLines: 9, lineHeight: 1.35 })
    p.gap(24)
    p.text(visual.source, 36, { color: palette.muted, maxLines: 2 })
    p.gap(48)
  }
  if (content.stats.length) drawStats(p, content.stats)

  p.font(30, 600)
  ctx.fillStyle = palette.muted
  ctx.textBaseline = 'top'
  ctx.fillText(input.footer, PAD, FOOTER_Y)
}

/** Draws a card as a 9:16 PNG, the shape story-style shares expect. */
export async function renderShareCard(input: ShareCardInput, palette: ShareCardPalette): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = SHARE_CARD_WIDTH
  canvas.height = SHARE_CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available')
  const images = input.content.visual?.kind === 'covers' ? await Promise.all(input.imageUrls.slice(0, 6).map(loadImage)) : []
  if (document.fonts?.ready) await document.fonts.ready
  paint(ctx, input, palette, images)
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the image'))), 'image/png')
  })
}
