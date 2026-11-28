import assert from "node:assert/strict"
import test from "node:test"
import { buildFolderRows, type FolderEntry, filterFolderEntries } from "../../src/core/rows.ts"
import { folderIndexFixture, NOW } from "../helpers/fixtures.ts"

const labels = (entries: readonly FolderEntry[]) =>
  entries.map(entry => (entry.kind === "header" ? `#${entry.label}(${entry.count})` : ` ${entry.id}`))

test("buildFolderRows pins favorites first, groups the rest by day, and marks the current folder", () => {
  const entries = buildFolderRows(folderIndexFixture(), {
    favorites: ["/code/old"],
    now: NOW,
    formatPath: value => value.replace("/code/", ""),
    current: "/code/app",
  })
  assert.deepEqual(labels(entries), [
    "#★ Favorites(1)",
    " /code/old",
    "#Today(1)",
    " /code/app",
    "#Yesterday(1)",
    " /code/docs",
    "#Wed, Oct 14(1)",
    " /code/zeta",
  ])
  const old = entries.find(entry => entry.id === "/code/old")
  assert.equal(old?.kind === "row" && old.favorite, true)
  assert.equal(old?.kind === "row" && old.updated, "2d ago")
  const app = entries.find(entry => entry.kind === "row" && entry.id === "/code/app")
  assert.equal(app?.kind === "row" && app.display, "app")
  assert.equal(app?.kind === "row" && app.current, true)
  assert.equal(app?.kind === "row" && app.favorite, false)
  assert.equal(app?.kind === "row" && app.updated, "1m ago")
  assert.equal(entries.find(entry => entry.id === "/code/zeta")?.kind === "row" && true, true)
  const zeta = entries.find(entry => entry.kind === "row" && entry.id === "/code/zeta")
  assert.equal(zeta?.kind === "row" && zeta.current, false)
})

test("buildFolderRows keeps favorites that are missing from the recent index", () => {
  const entries = buildFolderRows(folderIndexFixture(), { favorites: ["/code/gone", "/code/docs"], now: NOW })
  const favorites = entries.findIndex(entry => entry.kind === "header" && entry.label === "★ Favorites")
  assert.equal(favorites, 0)
  const header = entries[favorites]
  assert.equal(header?.kind === "header" && header.count, 2)
  const gone = entries.find(entry => entry.kind === "row" && entry.id === "/code/gone")
  assert.deepEqual(
    {
      favorite: gone?.kind === "row" && gone.favorite,
      updated: gone?.kind === "row" && gone.updated,
      sessionCount: gone?.kind === "row" && gone.sessionCount,
      display: gone?.kind === "row" && gone.display,
    },
    { favorite: true, updated: "", sessionCount: 0, display: "/code/gone" },
  )
  // The favorite copy of /code/docs is not repeated in the Yesterday section.
  assert.equal(entries.filter(entry => entry.id === "/code/docs").length, 1)
})

test("buildFolderRows sorts within sections by recency, then path", () => {
  const entries = buildFolderRows(
    [
      { directory: "/b", lastActive: NOW, sessionCount: 0, lastTitle: "", projectName: "" },
      { directory: "/a", lastActive: NOW, sessionCount: 0, lastTitle: "", projectName: "" },
      { directory: "/c", lastActive: NOW - 60_000, sessionCount: 0, lastTitle: "", projectName: "" },
    ],
    { now: NOW },
  )
  assert.deepEqual(
    entries.filter(entry => entry.kind === "row").map(entry => entry.id),
    ["/a", "/b", "/c"],
  )
})

test("buildFolderRows sorts favorites by recency, then path", () => {
  const entries = buildFolderRows(folderIndexFixture(), {
    favorites: ["/code/old", "/code/gone", "/code/app"],
    now: NOW,
  })
  assert.deepEqual(
    entries.filter(entry => entry.kind === "row").map(entry => entry.id),
    ["/code/app", "/code/old", "/code/gone", "/code/docs", "/code/zeta"],
  )
})

test("buildFolderRows buckets folders without activity as Older and shows no relative time", () => {
  const entries = buildFolderRows(
    [{ directory: "/code/new", lastActive: 0, sessionCount: 0, lastTitle: "", projectName: "" }],
    { now: NOW },
  )
  assert.deepEqual(labels(entries), ["#Older(1)", " /code/new"])
  const row = entries.find(entry => entry.kind === "row")
  assert.equal(row?.kind === "row" && row.updated, "")
})

test("buildFolderRows marks only the exact current directory", () => {
  const entries = buildFolderRows(folderIndexFixture(), { now: NOW, current: "/code/app" })
  assert.deepEqual(
    entries.filter(entry => entry.kind === "row" && entry.current).map(entry => entry.id),
    ["/code/app"],
  )
  const none = buildFolderRows(folderIndexFixture(), { now: NOW, current: "" })
  assert.equal(none.filter(entry => entry.kind === "row" && entry.current).length, 0)
})

test("buildFolderRows with nothing to show returns an empty list", () => {
  assert.deepEqual(buildFolderRows([], { now: NOW }), [])
  assert.deepEqual(buildFolderRows(undefined, {}), [])
})

// ---------------------------------------------------------------------------
// filterFolderEntries
// ---------------------------------------------------------------------------

test("filterFolderEntries matches on path, display, title, and project name with AND semantics", () => {
  const entries = buildFolderRows(folderIndexFixture(), {
    favorites: ["/code/old"],
    now: NOW,
    formatPath: value => value.replace("/code/", ""),
  })
  const ids = (list: readonly FolderEntry[]) => labels(list).map(label => label.replace(/\(\d+\)$/, ""))

  assert.deepEqual(ids(filterFolderEntries("app", entries)), ["#Today", " /code/app"])
  assert.deepEqual(ids(filterFolderEntries("code app", entries)), ["#Today", " /code/app"], "all terms must match")
  assert.deepEqual(
    ids(filterFolderEntries("fix login", entries)),
    ["#Today", " /code/app"],
    "matches the last session title",
  )
  assert.deepEqual(
    ids(filterFolderEntries("old", entries)),
    ["#★ Favorites", " /code/old"],
    "favorites section survives with its row",
  )
  assert.deepEqual(ids(filterFolderEntries("nothing-here", entries)), [])
  assert.deepEqual(ids(filterFolderEntries("", entries)), ids(entries), "an empty query keeps every section")
  assert.deepEqual(ids(filterFolderEntries("  ", entries)), ids(entries))
})

test("filterFolderEntries is case-insensitive and ignores non-string queries", () => {
  const entries = buildFolderRows(folderIndexFixture(), { now: NOW })
  assert.deepEqual(
    filterFolderEntries("APP", entries)
      .filter(entry => entry.kind === "row")
      .map(entry => entry.id),
    ["/code/app"],
  )
  assert.deepEqual(filterFolderEntries(null, entries), entries, "a missing query keeps the list")
  assert.deepEqual(filterFolderEntries(undefined, entries), entries)
})

test("filterFolderEntries recounts section headers after pruning", () => {
  const entries = buildFolderRows(folderIndexFixture(), { now: NOW })
  const filtered = filterFolderEntries("zeta", entries)
  const header = filtered.find(entry => entry.kind === "header")
  assert.equal(header?.kind === "header" && header.label, "Wed, Oct 14")
  assert.equal(header?.kind === "header" && header.count, 1)
})

test("filterFolderEntries never mutates its input", () => {
  const entries = buildFolderRows(folderIndexFixture(), { favorites: ["/code/old"], now: NOW })
  const before = JSON.stringify(entries)
  filterFolderEntries("app", entries)
  assert.equal(JSON.stringify(entries), before)
})

test("filterFolderEntries drops headers whose rows all filtered out, in the middle too", () => {
  const entries = buildFolderRows(
    [
      { directory: "/a", lastActive: NOW, sessionCount: 0, lastTitle: "", projectName: "" },
      { directory: "/b", lastActive: NOW - 86_400_000, sessionCount: 0, lastTitle: "", projectName: "" },
      { directory: "/c", lastActive: NOW - 2 * 86_400_000, sessionCount: 0, lastTitle: "", projectName: "" },
    ],
    { now: NOW },
  )
  const filtered = filterFolderEntries("/c", entries)
  assert.deepEqual(labels(filtered), ["#Wed, Oct 14(1)", " /c"])
})
