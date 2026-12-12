import assert from "node:assert/strict"
import test from "node:test"
import type { FolderPickerController } from "../../src/picker/controller.ts"
import { type FolderPickerDeps, runFolderPicker } from "../../src/picker/flow.ts"
import { fakeDialog } from "../helpers/fake-dialog.ts"
import { NOW, session } from "../helpers/fixtures.ts"

type ToastRecord = { message: string; variant?: string }

const sessions = () => [
  session("a", "/code/app", { updated: NOW - 60_000 }, "Fix login"),
  session("b", "/code/docs", { updated: NOW - 3_600_000 }),
]

function makeFlow(overrides: Partial<FolderPickerDeps> = {}) {
  const driver = fakeDialog()
  const switched: string[] = []
  const toasts: ToastRecord[] = []
  let controller: FolderPickerController | undefined
  const deps: FolderPickerDeps = {
    dialog: driver.dialog,
    layer: () => {},
    loadFolders: async () => ({ sessions: sessions(), projects: [] }),
    favorites: () => [],
    switchFolder: async (directory: string) => {
      switched.push(directory)
    },
    current: () => "/code/app",
    formatPath: value => value,
    now: () => NOW,
    toast: options => toasts.push(options),
    onController: value => {
      controller = value
    },
    ...overrides,
  }
  return { driver, switched, toasts, deps, done: runFolderPicker(deps), controller: () => controller }
}

test("a switch clears the dialog first, switches, and reports success", async () => {
  const flow = makeFlow()
  assert.deepEqual(await flow.driver.next(), { kind: "show" })
  flow.controller()?.activate()
  assert.deepEqual(await flow.done, { status: "switched", directory: "/code/app" })
  assert.deepEqual(flow.driver.setCalls, [{ size: "large" }])
  assert.equal(flow.driver.clearCount(), 1)
  assert.deepEqual(flow.switched, ["/code/app"])
  assert.deepEqual(flow.toasts, [{ message: "Switched to /code/app.", variant: "success" }])
})

test("closing the dialog cancels without switching", async () => {
  const flow = makeFlow()
  await flow.driver.next()
  flow.driver.closeShow()
  assert.deepEqual(await flow.done, { status: "cancelled" })
  assert.deepEqual(flow.switched, [])
  assert.deepEqual(flow.toasts, [])
})

test("a replaced dialog (another show) cancels the picker", async () => {
  const flow = makeFlow()
  await flow.driver.next()
  flow.driver.dialog.show(() => null)
  assert.deepEqual(await flow.done, { status: "cancelled" })
  assert.deepEqual(flow.switched, [])
})

test("a load failure surfaces as an error toast and no dialog", async () => {
  const flow = makeFlow({
    loadFolders: async () => {
      throw { _tag: "RpcError", data: { secret: "token" } }
    },
  })
  assert.deepEqual(await flow.done, { status: "error", message: "RpcError (no message)." })
  assert.deepEqual(flow.driver.shows, [], "no picker dialog was pushed")
  assert.deepEqual(flow.toasts, [
    { message: "Could not load recent folders from the server: RpcError (no message).", variant: "error" },
  ])
})

test("an empty server shows an alert instead of the picker", async () => {
  const flow = makeFlow({ loadFolders: async () => ({ sessions: [], projects: [] }) })
  assert.deepEqual(await flow.driver.next(), { kind: "alert" })
  assert.equal(flow.driver.alerts.length, 1)
  assert.match(flow.driver.alerts[0]?.options.message ?? "", /No recently opened folders were found/)
  flow.driver.closeAlert()
  assert.deepEqual(await flow.done, { status: "cancelled" })
  assert.equal(flow.driver.shows.length, 0)
})

test("favorites alone keep the picker usable", async () => {
  const flow = makeFlow({
    loadFolders: async () => ({ sessions: [], projects: [] }),
    favorites: () => ["/code/solo"],
  })
  assert.deepEqual(await flow.driver.next(), { kind: "show" })
  flow.controller()?.activate()
  assert.deepEqual(await flow.done, { status: "switched", directory: "/code/solo" })
})

test("non-array payloads collapse to an empty server", async () => {
  const flow = makeFlow({ loadFolders: async () => ({ sessions: "nope", projects: { length: 2 } }) })
  assert.deepEqual(await flow.driver.next(), { kind: "alert" })
  flow.driver.closeAlert()
  assert.deepEqual(await flow.done, { status: "cancelled" })
})

test("a server with only the synthetic global project gets the empty-server alert", async () => {
  const flow = makeFlow({
    loadFolders: async () => ({ sessions: [], projects: [{ canonical: "/", name: "global" }, { name: "no dir" }] }),
  })
  assert.deepEqual(await flow.driver.next(), { kind: "alert" })
  flow.driver.closeAlert()
  assert.deepEqual(await flow.done, { status: "cancelled" })
})

test("a switch failure reports the server error and does not toast success", async () => {
  const flow = makeFlow({
    switchFolder: async () => {
      throw new Error("location sync failed")
    },
  })
  await flow.driver.next()
  flow.controller()?.activate()
  assert.deepEqual(await flow.done, {
    status: "error",
    directory: "/code/app",
    message: "location sync failed",
  })
  assert.equal(flow.driver.clearCount(), 1, "the dialog closes before the switch attempt")
  assert.deepEqual(flow.toasts, [{ message: "Could not switch folders: location sync failed", variant: "error" }])
})

test("the success toast uses the formatted path", async () => {
  const flow = makeFlow({ formatPath: value => value.replace("/code/", "") })
  await flow.driver.next()
  flow.controller()?.activate()
  assert.deepEqual(await flow.done, { status: "switched", directory: "/code/app" })
  assert.deepEqual(flow.toasts, [{ message: "Switched to app.", variant: "success" }])
})

test("the controller is disposed when the flow ends", async () => {
  let disposed = false
  const flow = makeFlow({
    onController: controller => {
      const dispose = controller.dispose.bind(controller)
      controller.dispose = () => {
        disposed = true
        dispose()
      }
    },
  })
  await flow.driver.next()
  flow.driver.closeShow()
  assert.deepEqual(await flow.done, { status: "cancelled" })
  assert.equal(disposed, true)
})
