// Picker colors. Prefers the host's resolved theme tokens (context.theme) so
// the picker follows the user's OpenCode theme, and falls back per color to a
// static light/dark palette when a token is missing or unreadable. Same
// approach as opencode-context-doctor's paletteFrom: token paths are probed
// defensively, and RGBA tokens are converted to hex, duck-typed because the
// host's RGBA may come from its own copy of @opentui/core (instanceof fails).
import { RGBA, rgbToHex } from "@opentui/core"

export type FolderPalette = {
  readonly base: string
  readonly muted: string
  readonly accent: string
  readonly check: string
}

const DARK: FolderPalette = { base: "#e6edf3", muted: "#8b949e", accent: "#58a6ff", check: "#3fb950" }
const LIGHT: FolderPalette = { base: "#1f2328", muted: "#59636e", accent: "#0969da", check: "#1a7f37" }

/** The static palette for a theme mode (dark unless "light"). */
export function fallbackPalette(themeMode: string | undefined): FolderPalette {
  return themeMode === "light" ? LIGHT : DARK
}

function isRgbaLike(value: unknown): boolean {
  return (
    value instanceof RGBA ||
    (typeof value === "object" && value !== null && typeof (value as { toInts?: unknown }).toInts === "function")
  )
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

/**
 * A hex color for a token, or "" when it is not a usable color. Only hex
 * strings count (OpenTUI renders anything else as magenta), and RGBA tokens
 * whose intent is not a fixed RGB value (a system theme's terminal-default
 * or indexed colors) fall back: pinning their RGB snapshot would, for
 * example, draw white text on a light terminal.
 */
function asColor(value: unknown): string {
  if (typeof value === "string") {
    const text = value.trim()
    return HEX.test(text) ? text : ""
  }
  if (!isRgbaLike(value)) return ""
  const intent = (value as { intent?: unknown }).intent
  if (intent !== undefined && intent !== "rgb") return ""
  try {
    const hex = rgbToHex(value as RGBA)
    return HEX.test(hex) ? hex : ""
  } catch {
    return ""
  }
}

function at(value: unknown, path: readonly string[]): unknown {
  let current = value
  for (const key of path) {
    if (typeof current !== "object" || current === null) return undefined
    current = (current as Record<string, unknown>)[key]
  }
  return current
}

/** First usable color among `paths` in the theme, else `fallback`. */
function pick(theme: unknown, paths: readonly (readonly string[])[], fallback: string): string {
  for (const path of paths) {
    const color = asColor(at(theme, path))
    if (color) return color
  }
  return fallback
}

/**
 * Resolves the picker colors from the host theme (`ResolvedTheme` from
 * @opencode/theme/tui) with a per-color fallback to the static palette.
 */
export function folderPalette(theme: unknown, themeMode: string | undefined): FolderPalette {
  const fallback = fallbackPalette(themeMode)
  return {
    base: pick(theme, [["text", "base"]], fallback.base),
    muted: pick(theme, [["text", "muted"]], fallback.muted),
    // markdown.link is the theme's interactive accent as a foreground color,
    // resolved for the current mode (OpenCode's default theme: #fab283).
    // text.action.primary is deliberately not used: it is the text color *on*
    // a primary button and equals text.base in the default theme, which would
    // erase the highlight and section-header accent.
    accent: pick(
      theme,
      [
        ["markdown", "link"],
        ["accent", "base"],
      ],
      fallback.accent,
    ),
    check: pick(theme, [["text", "feedback", "success", "base"]], fallback.check),
  }
}
