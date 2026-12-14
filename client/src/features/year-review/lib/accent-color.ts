import { oklchToHex, parseOklch, readCssColor } from '@/lib/css-color'

/** The primary token turned by `hue` degrees, as a colour canvas and chart code can use. */
export function accentColor(hue: number, fallback: string): string {
  const primary = parseOklch(readCssColor('--primary'))
  return primary ? oklchToHex(primary.l, primary.c, primary.h + hue) : fallback
}

/** The same colour for CSS, left to the browser so it follows the live theme. */
export function accentCss(hue: number): string {
  return `oklch(from var(--primary) l c calc(h + ${hue}))`
}
