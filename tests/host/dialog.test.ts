import assert from "node:assert/strict"
import test from "node:test"
import type { JSX } from "@opentui/solid"
import { deferredDialog } from "../../src/host/dialog.ts"
import { tick } from "../helpers/async.ts"
import { fakeDialog } from "../helpers/fake-dialog.ts"

const render = () => null as unknown as JSX.Element

test("show waits a macrotask, then pushes the dialog", async () => {
  const host = fakeDialog()
  const dialog = deferredDialog(host.dialog)
  const closed: boolean[] = []
  void dialog.show(render, () => closed.push(true))
  assert.equal(host.shows.length, 0, "the dialog is not pushed while the key dispatch is still running")
  await tick()
  assert.equal(host.shows.length, 1)
  host.closeShow()
  assert.deepEqual(closed, [true], "the host's onClose reaches the flow")
})

test("set and clear delegate immediately", () => {
  const host = fakeDialog()
  const dialog = deferredDialog(host.dialog)
  dialog.set?.({ size: "large", centered: true })
  dialog.clear()
  assert.deepEqual(host.setCalls, [{ size: "large", centered: true }])
  assert.equal(host.clearCount(), 1)
})

test("alert waits a macrotask and resolves with the host's alert", async () => {
  const host = fakeDialog()
  const dialog = deferredDialog(host.dialog)
  let settled = false
  const pending = dialog.alert({ title: "Recent folders", message: "None found." }).then(() => {
    settled = true
  })
  assert.equal(host.alerts.length, 0)
  await tick()
  assert.equal(host.alerts.length, 1)
  assert.equal(settled, false, "the flow waits for the user to dismiss the alert")
  host.closeAlert()
  await pending
  assert.equal(settled, true)
})
