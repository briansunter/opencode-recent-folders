// Integration tests for the host wiring: these run the real setup against a
// typed fake host, mount the real dialog JSX, and drive the same keymap
// commands the host would — from the command palette down to navigation.
import assert from "node:assert/strict"
import test from "node:test"
import { RGBA } from "@opentui/core"
import { FolderLocation } from "../../src/core/index.ts"
import { DEFAULT_FOLDERS_BIND } from "../../src/host/options.ts"
import { setupRecentFolders } from "../../src/host/setup.ts"
import { OPEN_COMMAND_ID } from "../../src/ids.ts"
import { settle, tick, waitFor } from "../helpers/async.ts"
import { type FakeHost, type FakeHostOptions, fakeHost } from "../helpers/fake-host.ts"
import { DAY, NOW, session } from "../helpers/fixtures.ts"
import { mountLatestDialog } from "../helpers/mount-dialog.tsx"

const sessions = () => [
  session("a", "/code/app", { updated: NOW - 60_000 }, "Fix login"),
  session("b", "/code/docs", { updated: NOW - DAY }),
]

function startHost(init: FakeHostOptions = {}) {
  const fake = fakeHost({ sessions: sessions(), ...init })
  setupRecentFolders(fake.host)
  const command = fake.layers[0]?.commands?.find(entry => entry.id === OPEN_COMMAND_ID)
  assert.ok(command, "setup registered the open command")
  return { fake, command }
}

function modalOf(fake: FakeHost) {
  const layer = fake.layers.at(-1)
  assert.ok(layer, "the dialog registered a keymap layer")
  return layer
}

test("setup registers one global command with the documented shape", () => {
  const { fake, command } = startHost({ options: { foldersBind: "  ctrl+alt+f  " } })
  assert.equal(fake.layers.length, 1)
  assert.equal(fake.layers[0]?.mode, "global")
  assert.equal(command.id, OPEN_COMMAND_ID)
  assert.equal(command.title, "Open recent folders")
  assert.equal(command.group, "Recent Folders")
  assert.equal(command.palette, true)
  assert.equal(command.suggested, true)
  assert.deepEqual(command.slash, { name: "folders", aliases: ["recent"] })
  assert.equal(command.bind, "ctrl+alt+f", "the option binding is trimmed")
  assert.ok((command.description ?? "").length > 20)
})

test("the default binding is <leader>f and foldersBind false disables it", () => {
  assert.equal(startHost().command.bind, DEFAULT_FOLDERS_BIND)
  assert.equal(startHost({ options: { foldersBind: false } }).command.bind, false)
  assert.equal(startHost({ options: { foldersBind: 42 } }).command.bind, DEFAULT_FOLDERS_BIND)
})

test("the command opens the real picker and Enter switches the folder", async () => {
  const { fake, command } = startHost()
  command.run?.()
  await waitFor(() => fake.dialog.shows.length === 1)
  const mounted = await mountLatestDialog(fake.dialog)
  try {
    const enter = modalOf(fake).commands?.find(entry => entry.bind === "enter")
    assert.ok(enter?.run, "the dialog bound enter")
    enter.run()
    await waitFor(() => fake.navigations.length === 1)
    const destination = fake.navigations[0] as { type: string; location: FolderLocation }
    assert.equal(destination.type, "home")
    assert.ok(destination.location instanceof FolderLocation)
    assert.equal(destination.location.directory, "/code/app")
    assert.deepEqual(JSON.parse(JSON.stringify(destination.location)), { directory: "/code/app" })
    assert.deepEqual(fake.toasts, [{ message: "Switched to /code/app.", variant: "success" }])
    assert.equal(fake.dialog.clearCount(), 1, "the dialog closed before navigating")
    assert.equal(fake.sessionCalls.length, 1, "sessions came from the server")
    assert.equal(fake.projectCalls.sync, 1)
  } finally {
    await mounted.setup.dispose()
  }
})

test("the picker marks the live location and formats paths", async () => {
  const { fake, command } = startHost({
    location: { directory: "/code/docs" },
    formatPath: value => value.replace("/code/", ""),
  })
  command.run?.()
  await waitFor(() => fake.dialog.shows.length === 1)
  const mounted = await mountLatestDialog(fake.dialog)
  try {
    const frame = mounted.frame()
    assert.match(frame, /Recent folders — 2 folders/)
    assert.ok(!frame.includes("/code/app"), "rows show the host's formatted path")
    assert.match(frame, /app/)
    const docsLine = frame.split("\n").find(line => line.includes("docs"))
    assert.ok(docsLine?.includes("●"), "the current folder is marked")
  } finally {
    fake.dialog.closeShow()
    await tick()
    await mounted.setup.dispose()
  }
})

test("the picker reads the host theme each time it opens", async () => {
  const { fake, command } = startHost()
  fake.setTheme({ text: { base: RGBA.fromInts(0x12, 0x34, 0x56) } })
  command.run?.()
  await waitFor(() => fake.dialog.shows.length === 1)
  const mounted = await mountLatestDialog(fake.dialog)
  try {
    const title = mounted.setup
      .captureSpans()
      .lines.flatMap(line => line.spans)
      .find(span => span.text.includes("Recent folders"))
    assert.ok(title?.fg.equals(RGBA.fromHex("#123456")), "the title follows context.theme.text.base")
  } finally {
    fake.dialog.closeShow()
    await tick()
    await mounted.setup.dispose()
  }
})

test("a second command run while the picker is open is ignored", async () => {
  const { fake, command } = startHost()
  command.run?.()
  command.run?.()
  await waitFor(() => fake.dialog.shows.length === 1)
  await settle(10)
  assert.equal(fake.dialog.shows.length, 1, "no second modal is stacked")
  fake.dialog.closeShow()
  await tick()
  command.run?.()
  await waitFor(() => fake.dialog.shows.length === 2)
  assert.equal(fake.dialog.shows.length, 2, "the command is usable again after the flow ends")
  fake.dialog.closeShow()
  await tick()
})

test("ctrl+f in the picker persists to durable storage", async () => {
  const { fake, command } = startHost()
  command.run?.()
  await waitFor(() => fake.dialog.shows.length === 1)
  const mounted = await mountLatestDialog(fake.dialog)
  try {
    const favorite = modalOf(fake).commands?.find(entry => entry.bind === "ctrl+f")
    assert.ok(favorite?.run, "the dialog bound ctrl+f")
    favorite.run()
    await waitFor(() => fake.writes.length === 1)
    assert.deepEqual(fake.writes[0], { key: "favorites", value: { folders: ["/code/app"] } })
  } finally {
    fake.dialog.closeShow()
    await tick()
    await mounted.setup.dispose()
  }
})

test("stored favorites keep the picker usable with no recent activity", async () => {
  const { fake, command } = startHost({
    sessions: [],
    projects: [],
    storage: { favorites: { folders: ["/code/solo"] } },
  })
  command.run?.()
  await waitFor(() => fake.dialog.shows.length === 1)
  assert.equal(fake.dialog.shows.length, 1, "favorites are enough to open the picker")
  const mounted = await mountLatestDialog(fake.dialog)
  try {
    assert.match(mounted.frame(), /★ Favorites \(1\)/)
    assert.match(mounted.frame(), /\/code\/solo/)
  } finally {
    fake.dialog.closeShow()
    await tick()
    await mounted.setup.dispose()
  }
})

test("a discovery failure is reported as a toast through the host", async () => {
  const { fake, command } = startHost({ sessionListError: new Error("server down") })
  command.run?.()
  await waitFor(() => fake.toasts.length === 1)
  assert.deepEqual(fake.toasts, [
    { message: "Could not load recent folders from the server: server down", variant: "error" },
  ])
  assert.equal(fake.dialog.shows.length, 0)
})

test("an unexpected flow failure is reported and the command stays usable", async () => {
  const { fake, command } = startHost({ sessions: [], projects: [], alertError: new Error("alert failed") })
  command.run?.()
  await waitFor(() => fake.toasts.length === 1)
  assert.deepEqual(fake.toasts, [{ message: "alert failed", variant: "error" }])
  command.run?.()
  await waitFor(() => fake.toasts.length === 2)
  assert.deepEqual(fake.toasts.at(-1), { message: "alert failed", variant: "error" })
})
