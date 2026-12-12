import assert from "node:assert/strict"
import test from "node:test"
import {
  buildFolderIndex,
  lastActiveOf,
  projectActive,
  projectDirectory,
  sessionDirectory,
} from "../../src/core/folders.ts"
import { DAY, HOUR, MINUTE, NOW, session } from "../helpers/fixtures.ts"

// ---------------------------------------------------------------------------
// Field extraction
// ---------------------------------------------------------------------------

test("lastActiveOf takes the highest valid timestamp of viewed/updated/created", () => {
  assert.equal(lastActiveOf(session("a", "/x", { viewed: 30, updated: 20, created: 10 })), 30)
  assert.equal(lastActiveOf(session("a", "/x", { updated: 20, created: 10 })), 20)
  assert.equal(lastActiveOf(session("a", "/x", { created: 10 })), 10)
  assert.equal(lastActiveOf(session("a", "/x", { viewed: "soon", updated: NaN })), 0)
  assert.equal(lastActiveOf(session("a", "/x", { viewed: -5 })), 0, "negative timestamps are ignored")
  assert.equal(lastActiveOf({}), 0)
  assert.equal(lastActiveOf(undefined), 0)
})

test("sessionDirectory reads location.directory, falls back to directory, and trims", () => {
  assert.equal(sessionDirectory(session("a", "/code/app", {})), "/code/app")
  assert.equal(sessionDirectory({ id: "a", directory: " /code/legacy " }), "/code/legacy")
  assert.equal(sessionDirectory({ id: "a", location: { directory: "  " } }), "")
  assert.equal(sessionDirectory({ id: "a" }), "")
  assert.equal(sessionDirectory(undefined), "")
})

test("projectDirectory excludes the synthetic global project and empty canonicals", () => {
  assert.equal(projectDirectory({ canonical: "/code/app" }), "/code/app")
  assert.equal(projectDirectory({ canonical: " /code/app " }), "/code/app")
  assert.equal(projectDirectory({ canonical: "/" }), "")
  assert.equal(projectDirectory({ canonical: "  " }), "")
  assert.equal(projectDirectory({}), "")
})

test("projectActive takes the highest of active/updated/created", () => {
  assert.equal(projectActive({ time: { active: 30, updated: 20, created: 10 } }), 30)
  assert.equal(projectActive({ time: { updated: 20, created: 10 } }), 20)
  assert.equal(projectActive({ time: { active: NaN } }), 0)
  assert.equal(projectActive({}), 0)
})

// ---------------------------------------------------------------------------
// buildFolderIndex
// ---------------------------------------------------------------------------

test("buildFolderIndex merges sessions and projects per directory", () => {
  const sessions = [
    session(
      "a",
      "/code/app",
      { created: NOW - 10 * DAY, updated: NOW - 5 * MINUTE, viewed: NOW - MINUTE },
      "Fix login",
    ),
    session("b", "/code/app", { created: NOW - 20 * DAY, updated: NOW - 30 * DAY }, "Old work"),
    session("c", "/code/docs", { updated: NOW - HOUR }),
  ]
  const projects = [
    { canonical: "/code/app", name: "app", time: { active: NOW - 2 * DAY, created: NOW - 90 * DAY } },
    { canonical: "/", name: "global", time: { active: NOW } },
    { canonical: "/code/empty", name: "empty", time: { active: NOW - 3 * DAY } },
    { canonical: "/code/docs", name: "docs", time: { active: NOW - 4 * HOUR } },
  ]
  const index = buildFolderIndex(sessions, projects)
  const byDirectory = new Map(index.map(folder => [folder.directory, folder] as const))
  assert.deepEqual([...byDirectory.keys()].sort(), ["/code/app", "/code/docs", "/code/empty"])

  assert.deepEqual(byDirectory.get("/code/app"), {
    directory: "/code/app",
    lastActive: NOW - MINUTE, // session viewed beats every other timestamp
    sessionCount: 2,
    lastTitle: "Fix login", // title of the most recently active session
    projectName: "app",
    fromProject: true,
  })
  assert.deepEqual(byDirectory.get("/code/docs"), {
    directory: "/code/docs",
    lastActive: NOW - HOUR, // session activity beats the older project active time
    sessionCount: 1,
    lastTitle: "",
    projectName: "docs",
    fromProject: true,
  })
  assert.deepEqual(byDirectory.get("/code/empty"), {
    directory: "/code/empty",
    lastActive: NOW - 3 * DAY,
    sessionCount: 0,
    lastTitle: "",
    projectName: "empty",
    fromProject: true,
  })
})

test("buildFolderIndex tolerates malformed input", () => {
  assert.deepEqual(buildFolderIndex(undefined, undefined), [])
  assert.deepEqual(buildFolderIndex([null, 7, {}], [{ canonical: "/" }]), [])
  // A session with no directory is skipped, not counted.
  assert.deepEqual(buildFolderIndex([session("a", "", { updated: 1 })], []), [])
})

test("buildFolderIndex keeps the title of the newest titled session", () => {
  // Sessions arrive newest first, like client.session.list's desc order.
  const [app] = buildFolderIndex(
    [
      session("new", "/code/app", { updated: NOW }, "new title"),
      session("old", "/code/app", { updated: NOW - DAY }, "older title"),
    ],
    [],
  )
  assert.equal(app?.lastTitle, "new title")
  assert.equal(app?.sessionCount, 2)
})

test("buildFolderIndex falls back to the newest session that has a title", () => {
  const [app] = buildFolderIndex(
    [
      session("new", "/code/app", { updated: NOW }, ""),
      session("old", "/code/app", { updated: NOW - DAY }, "older title"),
    ],
    [],
  )
  assert.equal(app?.lastTitle, "older title", "an untitled newest session does not hide the title")
})

test("buildFolderIndex picks the newest title regardless of input order", () => {
  const titled = buildFolderIndex(
    [
      session("new", "/code/app", { updated: NOW }, "new title"),
      session("old", "/code/app", { updated: NOW - DAY }, "old title"),
    ],
    [],
  )
  const titledReversed = buildFolderIndex(
    [
      session("old", "/code/app", { updated: NOW - DAY }, "old title"),
      session("new", "/code/app", { updated: NOW }, "new title"),
    ],
    [],
  )
  const untitledNewest = buildFolderIndex(
    [
      session("old", "/code/app", { updated: NOW - DAY }, "older title"),
      session("new", "/code/app", { updated: NOW }, ""),
    ],
    [],
  )
  assert.equal(titled[0]?.lastTitle, "new title")
  assert.equal(titledReversed[0]?.lastTitle, "new title")
  assert.equal(untitledNewest[0]?.lastTitle, "older title")
})

test("buildFolderIndex takes the later of session and project activity", () => {
  const [app] = buildFolderIndex(
    [session("a", "/code/app", { updated: NOW - 5 * DAY })],
    [{ canonical: "/code/app", name: "app", time: { active: NOW - HOUR } }],
  )
  assert.equal(app?.lastActive, NOW - HOUR)
  assert.equal(app?.sessionCount, 1)
  assert.equal(app?.fromProject, true)
})

test("buildFolderIndex merges directories that differ only by whitespace", () => {
  const index = buildFolderIndex(
    [session("a", " /code/app ", { updated: NOW })],
    [{ canonical: "/code/app", name: " app ", time: { active: NOW - DAY } }],
  )
  assert.equal(index.length, 1)
  assert.deepEqual(
    { directory: index[0]?.directory, projectName: index[0]?.projectName, sessions: index[0]?.sessionCount },
    { directory: "/code/app", projectName: "app", sessions: 1 },
  )
})

test("buildFolderIndex keeps the first project name when later entries have none", () => {
  const [app] = buildFolderIndex(
    [],
    [
      { canonical: "/code/app", name: "app" },
      { canonical: "/code/app", name: "   " },
    ],
  )
  assert.equal(app?.projectName, "app")
})

test("a blank location.directory falls back to the legacy directory", () => {
  assert.equal(sessionDirectory({ location: { directory: "  " }, directory: "/code/legacy" }), "/code/legacy")
  assert.equal(sessionDirectory({ location: { directory: 42 }, directory: "/code/legacy" }), "/code/legacy")
  assert.equal(sessionDirectory({ location: { directory: "/code/new" }, directory: "/code/legacy" }), "/code/new")
})

test("on equal activity the newer (first-listed) session keeps the title", () => {
  const [folder] = buildFolderIndex(
    [
      { id: "new", directory: "/code/app", title: "Newest", time: { updated: 5 } },
      { id: "old", directory: "/code/app", title: "Older", time: { updated: 5 } },
      { id: "none-a", directory: "/code/other", title: "First" },
      { id: "none-b", directory: "/code/other", title: "Second" },
    ],
    [],
  )
  assert.equal(folder?.lastTitle, "Newest")
  const other = buildFolderIndex(
    [
      { id: "none-a", directory: "/code/other", title: "First" },
      { id: "none-b", directory: "/code/other", title: "Second" },
    ],
    [],
  )[0]
  assert.equal(other?.lastTitle, "First")
})
