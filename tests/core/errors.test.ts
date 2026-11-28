import assert from "node:assert/strict"
import test from "node:test"
import { errorMessage } from "../../src/core/errors.ts"

test("errorMessage extracts safe strings from errors and RPC-shaped objects", () => {
  assert.equal(errorMessage("  boom  "), "boom")
  assert.equal(errorMessage(new Error("real failure")), "real failure")
  assert.equal(errorMessage({ _tag: "RpcError", message: "server said no" }), "server said no")
  // No message: fall back to the tag and never serialize the payload.
  const rpc = { _tag: "RpcError", data: { secret: "token" } }
  assert.equal(errorMessage(rpc), "RpcError (no message).")
  assert.ok(!errorMessage(rpc).includes("token"))
  assert.equal(errorMessage(null), "Unknown error.")
  assert.equal(errorMessage(undefined), "Unknown error.")
  assert.equal(errorMessage({}), "Unknown error.")
  assert.equal(errorMessage(7), "7")
})

test("errorMessage falls back from a blank message to type and code tags", () => {
  assert.equal(errorMessage({ message: "   ", type: "Timeout" }), "Timeout (no message).")
  assert.equal(errorMessage({ message: "", code: " E_OFFLINE " }), "E_OFFLINE (no message).")
  assert.equal(errorMessage({ code: 42 }), "Unknown error.", "non-string fields are ignored")
  assert.equal(errorMessage("   "), "Unknown error.")
  assert.equal(errorMessage(0), "0")
})

test("errorMessage never serializes unknown payloads", () => {
  const rpc = { _tag: "RpcError", data: { prompt: "private" }, nested: { secret: "token" } }
  const message = errorMessage(rpc)
  assert.equal(message, "RpcError (no message).")
  assert.ok(!message.includes("private"), "payload contents never reach the message")
  assert.ok(!message.includes("token"))
})

test("errorMessage uses the first known tag field", () => {
  assert.equal(errorMessage({ type: "AbortError", code: "E_ABORT" }), "AbortError (no message).")
})
