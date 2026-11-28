import assert from "node:assert/strict"
import test from "node:test"
import { createFlowGate } from "../../src/host/exclusive.ts"
import { tick } from "../helpers/async.ts"

/** A flow the test can finish on demand. */
function deferredFlow() {
  const started: number[] = []
  let release: (() => void) | undefined
  const flow = () => {
    started.push(started.length + 1)
    return new Promise<void>(resolve => {
      release = resolve
    })
  }
  return { flow, started, release: () => release?.() }
}

test("a second run is ignored while the first is pending, then allowed again", async () => {
  const gate = createFlowGate(() => {})
  const pending = deferredFlow()
  const run = gate(pending.flow)
  run()
  run()
  await tick()
  assert.deepEqual(pending.started, [1], "the second run never starts a second flow")
  pending.release()
  await tick()
  run()
  await tick()
  assert.deepEqual(pending.started, [1, 2], "the guard releases when the flow ends")
})

test("a rejected flow is reported and releases the guard", async () => {
  const errors: unknown[] = []
  const gate = createFlowGate(error => errors.push(error))
  gate(async () => {
    throw new Error("boom")
  })()
  await tick()
  assert.equal(errors.length, 1)
  assert.equal((errors[0] as Error).message, "boom")
  let ran = false
  gate(async () => {
    ran = true
  })()
  await tick()
  assert.equal(ran, true, "a failed flow does not lock the command out")
})
