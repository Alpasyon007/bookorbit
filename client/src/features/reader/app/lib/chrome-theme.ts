import type { ThemeMode } from '@/features/reader/epub/constants/themes'

function mix(base: string, into: string, percent: number): string {
  return `color-mix(in oklab, ${base} ${100 - percent}%, ${into})`
}

/**
 * Theme tokens that redraw the app reader's controls in the colours of the page under them, so the
 * bars and sheets read as part of the book. Set as an inline style; every Tailwind colour inside follows.
 */
export function readerChromeTokens(mode: ThemeMode): Record<string, string> {
  const raised = mix(mode.bg, mode.fg, 4)
  return {
    '--background': mode.bg,
    '--foreground': mode.fg,
    '--card': raised,
    '--card-foreground': mode.fg,
    '--popover': raised,
    '--popover-foreground': mode.fg,
    '--muted': mix(mode.bg, mode.fg, 11),
    '--muted-foreground': mix(mode.fg, mode.bg, 30),
    '--border': mix(mode.bg, mode.fg, 16),
    '--primary': mode.link,
    '--primary-foreground': mode.bg,
  }
}
