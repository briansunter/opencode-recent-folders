import assert from "node:assert/strict"
import test from "node:test"
import { RGBA } from "@opentui/core"
import { fallbackPalette, folderPalette } from "../../src/picker/palette.ts"

const DARK = { base: "#e6edf3", muted: "#8b949e", accent: "#58a6ff", check: "#3fb950" }
const LIGHT = { base: "#1f2328", muted: "#59636e", accent: "#0969da", check: "#1a7f37" }

/** The token paths a ResolvedTheme from @opencode/theme/tui carries. */
const resolvedTheme = {
  text: {
    base: RGBA.fromInts(0x10, 0x20, 0x30),
    muted: RGBA.fromInts(0x40, 0x50, 0x60),
    // Text on a primary button: equal to text.base in the default theme, so
    // it must not become the accent.
    action: { primary: { base: RGBA.fromInts(0x10, 0x20, 0x30) } },
    feedback: { success: { base: RGBA.fromInts(0x01, 0x99, 0x02), muted: RGBA.fromInts(0, 0, 0) } },
  },
  markdown: { link: RGBA.fromInts(0xaa, 0xbb, 0xcc), heading: RGBA.fromInts(0x9d, 0x7c, 0xd8) },
}

test("without theme tokens the static palette for the mode is used", () => {
  assert.deepEqual(folderPalette(undefined, "dark"), DARK)
  assert.deepEqual(folderPalette({}, undefined), DARK)
  assert.deepEqual(folderPalette(null, "light"), LIGHT)
  assert.deepEqual(fallbackPalette("light"), LIGHT)
})

test("resolved RGBA theme tokens replace every static color", () => {
  assert.deepEqual(folderPalette(resolvedTheme, "dark"), {
    base: "#102030",
    muted: "#405060",
    accent: "#aabbcc",
    check: "#019902",
  })
})

test("an RGBA token from another copy of @opentui/core (instanceof fails) is still converted", () => {
  const foreign = { toInts: () => [0x11, 0x22, 0x33, 0xff] as [number, number, number, number] }
  assert.equal(folderPalette({ text: { base: foreign } }, "dark").base.toLowerCase(), "#112233")
})

test("missing, malformed, or throwing tokens fall back per color", () => {
  const broken = {
    toInts: () => {
      throw new Error("bad color")
    },
  }
  const palette = folderPalette(
    { text: { base: broken, muted: 7, action: "nope" }, accent: { base: "#123456" } },
    "light",
  )
  assert.deepEqual(palette, { base: LIGHT.base, muted: LIGHT.muted, accent: "#123456", check: LIGHT.check })
})

test("hex string tokens are accepted as-is", () => {
  assert.equal(folderPalette({ text: { base: "#abcdef" } }, "dark").base, "#abcdef")
  assert.equal(folderPalette({ text: { base: "   " } }, "dark").base, DARK.base, "blank strings fall back")
})

test("the accent comes from markdown.link, not the on-button text color", () => {
  // OpenCode 2.3.2's default theme, dumped from a live TUI.
  const opencodeDefault = {
    text: {
      base: RGBA.fromHex("#eeeeee"),
      muted: RGBA.fromHex("#808080"),
      action: { primary: { base: RGBA.fromHex("#eeeeee") } },
      feedback: { success: { base: RGBA.fromHex("#7fd88f") } },
    },
    markdown: { link: RGBA.fromHex("#fab283") },
  }
  assert.deepEqual(folderPalette(opencodeDefault, "dark"), {
    base: "#eeeeee",
    muted: "#808080",
    accent: "#fab283",
    check: "#7fd88f",
  })
})

test("malformed color strings and out-of-range RGBA values fall back", () => {
  assert.equal(folderPalette({ text: { base: "not-a-color" } }, "dark").base, DARK.base)
  assert.equal(folderPalette({ text: { base: "#12345" } }, "dark").base, DARK.base)
  assert.equal(folderPalette({ text: { base: "#ABCDEF" } }, "dark").base, "#ABCDEF")
  const nan = { toInts: () => [Number.NaN, 0, 0, 255] }
  assert.equal(folderPalette({ text: { muted: nan } }, "dark").muted, DARK.muted)
})

test("terminal-default and indexed colors fall back instead of becoming a fixed hex", () => {
  // A system theme's RGBA.defaultForeground() has no fixed RGB value;
  // converting it would pin white text even on a light terminal.
  const defaultForeground = { intent: "default", toInts: () => [255, 255, 255, 255] }
  const indexed = { intent: "indexed", toInts: () => [1, 2, 3, 255] }
  const rgb = { intent: "rgb", toInts: () => [1, 2, 3, 255] }
  assert.equal(folderPalette({ text: { base: defaultForeground } }, "light").base, LIGHT.base)
  assert.equal(folderPalette({ text: { base: indexed } }, "dark").base, DARK.base)
  assert.equal(folderPalette({ text: { base: rgb } }, "dark").base, "#010203")
})
