// Real-UI regression tests for the folder picker: they mount the actual
// dialog JSX through @opentui/solid's test renderer, type into the real
// search input, run the same keymap commands the host keymap would, and
// assert on rendered frames and flow outcomes.
import assert from "node:assert/strict"
import test from "node:test"
import { RGBA } from "@opentui/core"
import { MouseButtons } from "@opentui/core/testing"
import { PICKER_COMMAND } from "../../src/ids.ts"
import { waitFor } from "../helpers/async.ts"
import { NOW } from "../helpers/fixtures.ts"
import { settle, startPicker, uiProjects, uiSessions } from "../helpers/picker-harness.tsx"

test("the dialog renders day sections in recency order and marks the current folder", async () => {
  const picker = await startPicker()
  try {
    const frame = picker.frame()
    assert.match(frame, /Recent folders — 4 folders/)
    assert.ok(!frame.includes("★ Favorites"), "no favorites section while the list is empty")
    assert.match(frame, /Today \(1\)/)
    assert.match(frame, /Yesterday \(1\)/)
    assert.match(frame, /Tue, Oct 13 \(1\)/)
    assert.match(frame, /Sun, Oct 11 \(1\)/)
    assert.match(frame, /\/code\/app/)
    assert.match(frame, /\/code\/docs/)
    assert.match(frame, /\/code\/old/)
    assert.match(frame, /\/code\/empty/)
    assert.match(frame, /Fix login bug/, "the last session title is shown")
    assert.match(frame, /empty project/, "project-only folders show their project name")
    assert.match(frame, /●/, "the current folder is marked")
    assert.ok(frame.indexOf("Today") < frame.indexOf("Yesterday"), "newer sections come first")
    assert.ok(frame.indexOf("Yesterday") < frame.indexOf("Tue, Oct 13"))
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

test("shortcut footer fits at normal dialog widths", async () => {
  const picker = await startPicker({}, { width: 80, height: 34 })
  try {
    const frame = picker.frame()
    assert.match(frame, /switch\s+enter/)
    assert.match(frame, /favorite\s+ctrl\+f/)
    assert.match(frame, /close\s+escape/)
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

test("ctrl+f pins the highlighted folder on top and ctrl+f again unpins it", async () => {
  const picker = await startPicker()
  try {
    picker.runBind("ctrl+f") // initial highlight is /code/app
    await settle(5)
    await picker.setup.flush()
    assert.deepEqual(picker.toggled, ["/code/app"])
    const pinned = picker.frame()
    assert.match(pinned, /★ Favorites \(1\)/)
    assert.ok(pinned.indexOf("★ Favorites") < pinned.indexOf("/code/app"), "the favorite sits in the top section")
    assert.ok(!pinned.includes("Today"), "the folder left its date section")
    assert.match(pinned, /Recent folders — 4 folders · 1 favorite/)

    picker.runBind("ctrl+f")
    await settle(5)
    await picker.setup.flush()
    assert.deepEqual(picker.toggled, ["/code/app", "/code/app"])
    const unpinned = picker.frame()
    assert.ok(!unpinned.includes("★ Favorites"), "unpinning removes the section")
    assert.match(unpinned, /Today \(1\)/, "the folder is back in its date section")
    assert.ok(!unpinned.includes("1 favorite"), "the title drops the favorite count")
  } finally {
    picker.driver.closeShow()
    assert.deepEqual(await picker.done, { status: "cancelled" })
    await picker.setup.dispose()
  }
})

test("typing filters the live list by path and by project name", async () => {
  const picker = await startPicker()
  try {
    await picker.setup.mockInput.typeText("docs", 0)
    await picker.setup.flush()
    const filtered = picker.frame()
    assert.match(filtered, /\/code\/docs/)
    assert.ok(!filtered.includes("/code/app"), "non-matching rows are hidden")
    assert.match(filtered, /docs/, "the typed query is visible in the search field")

    for (let index = 0; index < 4; index++) await picker.setup.mockInput.pressKey("\b")
    await picker.setup.mockInput.typeText("project", 0)
    await picker.setup.flush()
    const byProject = picker.frame()
    assert.match(byProject, /\/code\/empty/, "a project-only folder matches by project name")
    assert.ok(!byProject.includes("/code/docs"))

    // The filtered selection stays actionable.
    picker.runBind("enter")
    const outcome = await picker.done
    assert.equal(outcome.status, "switched")
    assert.deepEqual(picker.switched, ["/code/empty"])
  } finally {
    await picker.setup.dispose()
  }
})

test("navigation skips headers, wraps, and enter switches the highlighted folder", async () => {
  const picker = await startPicker()
  try {
    // Initial highlight is the first row (/code/app, Today); "up" wraps to the
    // last row, skipping the intervening section headers.
    picker.runBind("up")
    picker.runBind("enter")
    const outcome = await picker.done
    assert.equal(outcome.status, "switched")
    assert.deepEqual(picker.switched, ["/code/empty"])
    assert.equal(picker.driver.clearCount(), 1, "the dialog is cleared before switching")
    assert.deepEqual(picker.driver.setCalls, [{ size: "large" }])
    assert.deepEqual(picker.toasts, [{ message: "Switched to /code/empty.", variant: "success" }])
  } finally {
    await picker.setup.dispose()
  }
})

test("down moves between rows rather than entries", async () => {
  const picker = await startPicker()
  try {
    picker.runBind("down")
    picker.runBind("enter")
    const outcome = await picker.done
    assert.equal(outcome.status, "switched")
    assert.deepEqual(picker.switched, ["/code/docs"], "one down press lands on the next row, not the Yesterday header")
  } finally {
    await picker.setup.dispose()
  }
})

test("home, end, and pagedown move through the rows only", async () => {
  const picker = await startPicker()
  try {
    picker.runBind("end")
    picker.runBind("home")
    picker.runBind("pagedown") // 10 steps over 4 rows wraps to index 2 (/code/old)
    picker.runBind("enter")
    const outcome = await picker.done
    assert.equal(outcome.status, "switched")
    assert.deepEqual(picker.switched, ["/code/old"])
  } finally {
    await picker.setup.dispose()
  }
})

test("escape returns false so the host closes the picker", async () => {
  const picker = await startPicker()
  try {
    assert.equal(picker.runBind("escape"), false)
    picker.driver.closeShow()
    assert.deepEqual(await picker.done, { status: "cancelled" })
  } finally {
    await picker.setup.dispose()
  }
})

test("the dialog registers its bindings in the host modal mode and never in the palette", async () => {
  const picker = await startPicker()
  try {
    const layer = picker.layers.at(-1)
    assert.ok(layer, "the dialog registered a keymap layer")
    assert.equal(layer.mode, "modal", "dialog keys live in the host's modal scope only")
    const binds = (layer.commands ?? []).map(command => command.bind)
    for (const bind of ["up", "down", "pageup", "pagedown", "home", "end", "enter", "ctrl+f", "escape"]) {
      assert.ok(binds.includes(bind), `${bind} is bound`)
    }
    assert.ok((layer.commands ?? []).every(command => command.palette !== true))
    picker.driver.closeShow()
    await picker.done
  } finally {
    await picker.setup.dispose()
  }
})

test("an empty server list shows an alert instead of the picker", async () => {
  const picker = await startPicker({ loadFolders: async () => ({ sessions: [], projects: [] }) })
  try {
    assert.equal(picker.first.kind, "alert")
    assert.equal(picker.driver.shows.length, 0, "no picker dialog was pushed")
    picker.driver.closeAlert()
    assert.deepEqual(await picker.done, { status: "cancelled" })
  } finally {
    await picker.setup.dispose()
  }
})

test("favorites alone keep the picker usable with no recent activity", async () => {
  const picker = await startPicker({
    loadFolders: async () => ({ sessions: [], projects: [] }),
    favorites: () => ["/code/solo"],
  })
  try {
    const frame = picker.frame()
    assert.match(frame, /★ Favorites \(1\)/)
    assert.match(frame, /\/code\/solo/)
    picker.runBind("enter")
    const outcome = await picker.done
    assert.equal(outcome.status, "switched")
    assert.deepEqual(picker.switched, ["/code/solo"])
  } finally {
    await picker.setup.dispose()
  }
})

test("a discovery failure surfaces as an error toast, not an empty picker", async () => {
  const picker = await startPicker({
    loadFolders: async () => {
      throw new Error("server down")
    },
  })
  try {
    const outcome = await picker.done
    assert.equal(outcome.status, "error")
    assert.deepEqual(picker.toasts, [
      { message: "Could not load recent folders from the server: server down", variant: "error" },
    ])
    assert.equal(picker.driver.shows.length, 0, "no picker dialog was pushed")
  } finally {
    await picker.setup.dispose()
  }
})

// ---------------------------------------------------------------------------
// Re-show, pointer, theme, and layout
// ---------------------------------------------------------------------------

test("re-showing the dialog keeps the query, the filter, and the favorites", async () => {
  const picker = await startPicker()
  try {
    await picker.setup.mockInput.typeText("docs", 0)
    await picker.setup.flush()
    assert.match(picker.frame(), /\/code\/docs/)
    picker.runBind("ctrl+f") // pin /code/docs
    await settle(5)
    await picker.setup.flush()
    assert.match(picker.frame(), /★ Favorites \(1\)/)

    picker.syncRender() // remount, like a host dialog replace/re-show
    await settle(5)
    await picker.setup.flush()
    const frame = picker.frame()
    assert.match(frame, /docs/, "the typed query is restored in the input")
    assert.ok(!frame.includes("/code/app"), "the filter is still applied")
    assert.match(frame, /★ Favorites \(1\)/, "the pinned favorite is still there")
    assert.equal(picker.layers.length, 2, "the remount registered a fresh modal layer")

    picker.runBind("enter")
    assert.deepEqual(await picker.done, { status: "switched", directory: "/code/docs" })
  } finally {
    await picker.setup.dispose()
  }
})

test("clicking a row switches to that folder", async () => {
  const picker = await startPicker()
  try {
    const lines = picker.frame().split("\n")
    const y = lines.findIndex(line => line.includes("/code/docs"))
    assert.ok(y >= 0, "the docs row is visible")
    const x = (lines[y]?.indexOf("/code/docs") ?? 0) + 2
    await picker.setup.mockMouse.click(x, y)
    await waitFor(() => picker.switched.length === 1)
    assert.deepEqual(picker.switched, ["/code/docs"])
    assert.deepEqual(await picker.done, { status: "switched", directory: "/code/docs" })
  } finally {
    await picker.setup.dispose()
  }
})

/** Screen position of a row's path text. */
function rowPosition(frame: string, path: string): { x: number; y: number } {
  const lines = frame.split("\n")
  const y = lines.findIndex(line => line.includes(path))
  assert.ok(y >= 0, `${path} is visible`)
  return { x: (lines[y]?.indexOf(path) ?? 0) + 2, y }
}

test("right and middle clicks do not switch folders", async () => {
  const picker = await startPicker()
  try {
    const { x, y } = rowPosition(picker.frame(), "/code/docs")
    await picker.setup.mockMouse.click(x, y, MouseButtons.RIGHT)
    await picker.setup.mockMouse.click(x, y, MouseButtons.MIDDLE)
    await settle(10)
    assert.deepEqual(picker.switched, [])
    assert.equal(picker.driver.clearCount(), 0, "the picker stays open")
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

test("releasing a drag over a folder does not switch to it", async () => {
  const picker = await startPicker()
  try {
    const frame = picker.frame()
    const docs = rowPosition(frame, "/code/docs")
    const app = rowPosition(frame, "/code/app")
    await picker.setup.mockMouse.drag(app.x, app.y, docs.x, docs.y)
    await settle(10)
    const lines = frame.split("\n")
    const titleY = lines.findIndex(line => line.includes("Recent folders"))
    await picker.setup.mockMouse.drag(4, titleY, docs.x, docs.y)
    await settle(10)
    await picker.setup.mockMouse.drag(docs.x, docs.y, docs.x + 6, docs.y)
    await settle(10)
    assert.deepEqual(picker.switched, [], "no drag ends in a switch")

    await picker.setup.mockMouse.click(docs.x, docs.y)
    await waitFor(() => picker.switched.length === 1)
    assert.deepEqual(picker.switched, ["/code/docs"], "a plain left click still switches")
    await picker.done
  } finally {
    await picker.setup.dispose()
  }
})

test("a press released off the rows does not arm a later release on that row", async () => {
  const picker = await startPicker()
  try {
    const frame = picker.frame()
    const docs = rowPosition(frame, "/code/docs")
    const titleY = frame.split("\n").findIndex(line => line.includes("Recent folders"))
    // Press on the row, release on the title with no drag reported on a row.
    await picker.setup.mockMouse.pressDown(docs.x, docs.y)
    await picker.setup.mockMouse.release(4, titleY)
    // A bare release on the row (no press there) must not switch.
    await picker.setup.mockMouse.emitMouseEvent("up", docs.x, docs.y)
    await settle(10)
    assert.deepEqual(picker.switched, [])
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

const paletteCases = [
  { mode: "dark", base: "#e6edf3", accent: "#58a6ff", check: "#3fb950" },
  { mode: "light", base: "#1f2328", accent: "#0969da", check: "#1a7f37" },
] as const

for (const palette of paletteCases) {
  test(`the ${palette.mode} theme mode uses the ${palette.mode} palette`, async () => {
    const picker = await startPicker({ themeMode: palette.mode })
    try {
      const spans = picker.setup.captureSpans().lines.flatMap(line => line.spans)
      const title = spans.find(span => span.text.includes("Recent folders"))
      assert.ok(title, "the title span is rendered")
      assert.ok(title.fg.equals(RGBA.fromHex(palette.base)), "the title uses the base color")
      const header = spans.find(span => span.text.includes("Today"))
      assert.ok(header, "a section header is rendered")
      assert.ok(header.fg.equals(RGBA.fromHex(palette.accent)), "section headers use the accent")
      const marker = spans.find(span => span.text.trim() === "●")
      assert.ok(marker, "the current marker is rendered")
      assert.ok(marker.fg.equals(RGBA.fromHex(palette.check)), "the current marker uses the check color")
    } finally {
      picker.driver.closeShow()
      await picker.done
      await picker.setup.dispose()
    }
  })
}

test("the host theme's tokens color the dialog", async () => {
  const picker = await startPicker({
    themeMode: "dark",
    theme: () => ({
      text: {
        base: RGBA.fromInts(0x10, 0x20, 0x30),
        muted: RGBA.fromInts(0x40, 0x50, 0x60),
        feedback: { success: { base: RGBA.fromInts(0x01, 0x99, 0x02) } },
      },
      markdown: { link: RGBA.fromInts(0xaa, 0xbb, 0xcc) },
    }),
  })
  try {
    const spans = picker.setup.captureSpans().lines.flatMap(line => line.spans)
    const title = spans.find(span => span.text.includes("Recent folders"))
    assert.ok(title?.fg.equals(RGBA.fromHex("#102030")), "the title uses text.base")
    const header = spans.find(span => span.text.includes("Today"))
    assert.ok(header?.fg.equals(RGBA.fromHex("#aabbcc")), "section headers use the theme's link accent")
    const marker = spans.find(span => span.text.trim() === "●")
    assert.ok(marker?.fg.equals(RGBA.fromHex("#019902")), "the current marker uses the success color")
    const meta = spans.find(span => span.text.includes("Fix login bug"))
    assert.ok(meta?.fg.equals(RGBA.fromHex("#405060")), "metadata uses text.muted")
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

test("without a theme mode the dialog uses the dark palette", async () => {
  const picker = await startPicker()
  try {
    const title = picker.setup
      .captureSpans()
      .lines.flatMap(line => line.spans)
      .find(span => span.text.includes("Recent folders"))
    assert.ok(title)
    assert.ok(title.fg.equals(RGBA.fromHex("#e6edf3")))
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

test("a short terminal scrolls the highlight into view and back", async () => {
  const picker = await startPicker({}, { width: 70, height: 20 })
  try {
    const before = picker.frame()
    assert.ok(before.includes("/code/app"), "the first rows are visible")
    assert.ok(!before.includes("/code/empty"), "the last row starts out of view")

    picker.runBind("end")
    const after = await picker.setup.waitForFrame(frame => frame.includes("/code/empty"))
    assert.ok(!after.includes("/code/app"), "the list scrolled past the first row")

    picker.runBind("home")
    const back = await picker.setup.waitForFrame(frame => frame.includes("/code/app"))
    assert.ok(!back.includes("/code/empty"), "the list scrolled back to the top")
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

test("scrolling keeps the highlighted row's metadata line and its section header visible", async () => {
  const picker = await startPicker({}, { width: 70, height: 20 })
  try {
    picker.runBind("end")
    const after = await picker.setup.waitForFrame(frame => frame.includes("/code/empty"))
    assert.match(after, /no sessions yet · empty project/, "the second line of the last row is not clipped")

    picker.runBind("home")
    const back = await picker.setup.waitForFrame(frame => frame.includes("/code/app"))
    assert.match(back, /Today \(1\)/, "the first row's section header scrolls back into view")
    assert.match(back, /1 session · last: Fix login bug/)
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

test("a capped discovery says so under the title", async () => {
  const picker = await startPicker({
    loadFolders: async () => ({ sessions: uiSessions(), projects: uiProjects(), truncated: true }),
  })
  try {
    assert.match(picker.frame(), /Only the newest 3 sessions were scanned; older folders may be missing\./)
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

test("a complete discovery shows no notice", async () => {
  const picker = await startPicker()
  try {
    assert.doesNotMatch(picker.frame(), /Only the newest/)
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

test("a multi-line project name stays on the row's metadata line", async () => {
  const picker = await startPicker({
    loadFolders: async () => ({
      sessions: [],
      projects: [{ canonical: "/code/multi", name: "line one\nline two", time: { active: NOW } }],
    }),
  })
  try {
    assert.match(picker.frame(), /no sessions yet · line one line two/)
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

test("a query with no matches explains itself and recounts the title", async () => {
  const picker = await startPicker()
  try {
    await picker.setup.mockInput.typeText("docs", 0)
    await picker.setup.flush()
    assert.match(picker.frame(), /Recent folders — 1 folder\b/, "the title counts the filtered rows")

    await picker.setup.mockInput.typeText("zzz", 0)
    await picker.setup.flush()
    const frame = picker.frame()
    assert.match(frame, /No folders match "docszzz"\./)
    assert.match(frame, /Recent folders — 0 folders/)
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

test("the footer shows the host's configured shortcuts", async () => {
  const picker = await startPicker({
    shortcut: id => (id === PICKER_COMMAND.switch ? ["ctrl+enter"] : undefined),
  })
  try {
    const frame = picker.frame()
    assert.match(frame, /switch\s+ctrl\+enter/, "a configured binding replaces the default label")
    assert.match(frame, /favorite\s+ctrl\+f/, "unconfigured actions keep their default label")
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})

test("the footer wraps instead of dropping actions in a narrow terminal", async () => {
  const picker = await startPicker({}, { width: 44, height: 30 })
  try {
    const frame = picker.frame()
    assert.match(frame, /switch\s+enter/)
    assert.match(frame, /favorite\s+ctrl\+f/)
    assert.match(frame, /close\s+escape/)
  } finally {
    picker.driver.closeShow()
    await picker.done
    await picker.setup.dispose()
  }
})
