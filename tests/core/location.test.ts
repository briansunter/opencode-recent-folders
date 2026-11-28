import assert from "node:assert/strict"
import test from "node:test"
import { FolderLocation } from "../../src/core/location.ts"

test("FolderLocation is a class instance whose only own field is directory", () => {
  const location = new FolderLocation("/code/app")
  assert.equal(location.directory, "/code/app")
  // The class prototype is what makes Solid's reconcile replace the reference
  // on every navigation (a plain object would be mutated in place, leaving
  // the route's location reference stable and the Home effect stale).
  assert.notEqual(Object.getPrototypeOf(location), Object.prototype)
  assert.equal(Object.getPrototypeOf(location), FolderLocation.prototype)
  // Serialization must look exactly like a LocationRef ({ directory }).
  assert.deepEqual(Object.keys(location), ["directory"])
  assert.deepEqual(JSON.parse(JSON.stringify(location)), { directory: "/code/app" })
})
