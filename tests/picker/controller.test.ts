import assert from "node:assert/strict"
import test from "node:test"
import { createSignal } from "solid-js"
import { createFolderPickerController, type FolderPickerControllerOptions } from "../../src/picker/controller.ts"
import { DAY, NOW, session } from "../helpers/fixtures.ts"

const sessions = [
  session("a", "/code/app", { updated: NOW - 60_000 }, "Fix login"),
  session("b", "/code/docs", { updated: NOW - DAY }),
  session("c", "/code/empty", { updated: NOW - 3 * DAY }),
]

function makeController(overrides: Partial<FolderPickerControllerOptions> = {}) {
  return createFolderPickerController({
    sessions,
    projects: [],
    favorites: () => [],
    now: () => NOW,
    current: () => "/code/app",
    ...overrides,
  })
}

const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0))

test("the first row is highlighted initially and the current folder is marked", () => {
  const controller = makeController()
  try {
    assert.equal(controller.highlightedId(), "/code/app")
    assert.equal(controller.highlightedRow()?.id, "/code/app")
    assert.deepEqual(
      controller.rows().map(row => row.id),
      ["/code/app", "/code/docs", "/code/empty"],
    )
    assert.deepEqual(
      controller.rows().map(row => row.current),
      [true, false, false],
    )
  } finally {
    controller.dispose()
  }
})

test("filtering keeps the nearest highlight when the selected row disappears", () => {
  const controller = makeController()
  try {
    controller.moveLast()
    assert.equal(controller.highlightedId(), "/code/empty")
    controller.setQuery("docs")
    assert.equal(controller.rows().length, 1)
    assert.equal(controller.highlightedId(), "/code/docs", "the highlight falls back into the filtered list")
  } finally {
    controller.dispose()
  }
})

test("move, moveFirst, and moveLast wrap around and skip section headers", () => {
  const controller = makeController()
  try {
    controller.move(-1)
    assert.equal(controller.highlightedId(), "/code/empty", "up from the first row wraps to the last")
    controller.move(1)
    assert.equal(controller.highlightedId(), "/code/app", "down from the last row wraps to the first")
    controller.move(10)
    assert.equal(controller.highlightedId(), "/code/docs", "page moves wrap like single steps")
    controller.moveFirst()
    assert.equal(controller.highlightedId(), "/code/app")
    controller.moveLast()
    assert.equal(controller.highlightedId(), "/code/empty")
  } finally {
    controller.dispose()
  }
})

test("with no rows every command is a no-op and nothing is requested", async () => {
  const controller = makeController({ sessions: [], projects: [] })
  try {
    controller.move(1)
    controller.moveFirst()
    controller.moveLast()
    controller.activate()
    assert.equal(controller.highlightedId(), undefined)
    const request = controller.takeRequest()
    const raced = await Promise.race([request, tick().then(() => "pending" as const)])
    assert.equal(raced, "pending", "activate never resolves the flow without a row")
  } finally {
    controller.dispose()
  }
})

test("activate queues the highlighted switch for takeRequest", async () => {
  const controller = makeController()
  try {
    controller.activate()
    assert.deepEqual(await controller.takeRequest(), { type: "switch", directory: "/code/app" })
  } finally {
    controller.dispose()
  }
})

test("takeRequest waits for the next activation", async () => {
  const controller = makeController()
  try {
    const pending = controller.takeRequest()
    controller.move(1)
    controller.activate()
    assert.deepEqual(await pending, { type: "switch", directory: "/code/docs" })
  } finally {
    controller.dispose()
  }
})

test("activateAt selects the row and ignores unknown directories", async () => {
  const controller = makeController()
  try {
    controller.activateAt("/code/docs")
    assert.equal(controller.highlightedId(), "/code/docs")
    assert.deepEqual(await controller.takeRequest(), { type: "switch", directory: "/code/docs" })
    controller.activateAt("/not/a/row")
    const raced = await Promise.race([controller.takeRequest(), tick().then(() => "pending" as const)])
    assert.equal(raced, "pending")
  } finally {
    controller.dispose()
  }
})

test("resetRequests drops a queued request and serves the next one", async () => {
  const controller = makeController()
  try {
    controller.activateAt("/code/docs")
    controller.resetRequests()
    const next = controller.takeRequest()
    controller.activateAt("/code/empty")
    assert.deepEqual(await next, { type: "switch", directory: "/code/empty" })
  } finally {
    controller.dispose()
  }
})

test("toggleFavorite toggles the highlighted directory", async () => {
  const toggled: string[] = []
  const controller = makeController({ toggleFavorite: directory => void toggled.push(directory) })
  try {
    controller.move(1)
    controller.toggleFavorite()
    await tick()
    assert.deepEqual(toggled, ["/code/docs"])
  } finally {
    controller.dispose()
  }
})

test("a failed favorite update surfaces as an error toast", async () => {
  const toasts: Array<{ message: string; variant?: string }> = []
  const controller = makeController({
    toggleFavorite: () => {
      throw { _tag: "RpcError", data: { secret: "token" } }
    },
    toast: options => toasts.push(options),
  })
  try {
    controller.toggleFavorite()
    await tick()
    assert.deepEqual(toasts, [{ message: "Could not update favorites: RpcError (no message).", variant: "error" }])
    assert.ok(!JSON.stringify(toasts).includes("token"), "the error payload never reaches the toast")
  } finally {
    controller.dispose()
  }
})

test("toggleFavorite is a no-op without a callback or a row", async () => {
  const noCallback = makeController()
  const toggled: string[] = []
  const noRows = makeController({
    sessions: [],
    projects: [],
    toggleFavorite: directory => void toggled.push(directory),
  })
  try {
    noCallback.toggleFavorite()
    noRows.toggleFavorite()
    await tick()
    assert.deepEqual(toggled, [])
  } finally {
    noCallback.dispose()
    noRows.dispose()
  }
})

test("titleLine counts rows and favorites with correct pluralization", () => {
  const controller = makeController()
  const single = makeController({ sessions: [session("a", "/code/app", { updated: NOW })] })
  const [favorites, setFavorites] = createSignal<string[]>([])
  const favorite = makeController({ favorites })
  try {
    assert.equal(controller.titleLine(), "Recent folders — 3 folders")
    assert.equal(single.titleLine(), "Recent folders — 1 folder")
    setFavorites(["/code/app"])
    assert.equal(favorite.titleLine(), "Recent folders — 3 folders · 1 favorite")
    setFavorites(["/code/app", "/code/docs"])
    assert.equal(favorite.titleLine(), "Recent folders — 3 folders · 2 favorites")
  } finally {
    controller.dispose()
    single.dispose()
    favorite.dispose()
  }
})

test("a live favorites change re-sorts the rows and the sections", () => {
  const [favorites, setFavorites] = createSignal<string[]>([])
  const controller = makeController({ favorites })
  try {
    assert.equal(controller.entries()[0]?.kind, "header")
    setFavorites(["/code/docs"])
    assert.deepEqual(
      controller.rows().map(row => row.id),
      ["/code/docs", "/code/app", "/code/empty"],
    )
    const favoriteHeader = controller.entries()[0]
    assert.equal(favoriteHeader?.kind === "header" && favoriteHeader.label, "★ Favorites")
    assert.equal(controller.rows()[0]?.favorite, true)
  } finally {
    controller.dispose()
  }
})

test("the title's favorite count follows the search filter", () => {
  const controller = makeController({ favorites: () => ["/code/app", "/code/docs"] })
  try {
    assert.equal(controller.titleLine(), "Recent folders — 3 folders · 2 favorites")
    controller.setQuery("empty")
    assert.equal(controller.titleLine(), "Recent folders — 1 folder")
    controller.setQuery("docs")
    assert.equal(controller.titleLine(), "Recent folders — 1 folder · 1 favorite")
  } finally {
    controller.dispose()
  }
})

test("the notice reports a capped discovery and is empty otherwise", () => {
  const capped = makeController({ truncatedAt: 1000 })
  const complete = makeController()
  try {
    assert.equal(capped.notice(), "Only the newest 1000 sessions were scanned; older folders may be missing.")
    assert.equal(complete.notice(), "")
  } finally {
    capped.dispose()
    complete.dispose()
  }
})
