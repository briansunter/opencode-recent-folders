import assert from "node:assert/strict"
import test from "node:test"
import { FolderLocation } from "../../src/core/index.ts"
import { createFolderSwitcher } from "../../src/host/switch-folder.ts"
import { fakeHost } from "../helpers/fake-host.ts"

test("switching navigates home with a FolderLocation", () => {
  const fake = fakeHost()
  const switchFolder = createFolderSwitcher(fake.host.ui.router)
  switchFolder("/code/docs")
  assert.equal(fake.navigations.length, 1)
  const destination = fake.navigations[0] as { type: string; location: FolderLocation }
  assert.equal(destination.type, "home")
  assert.ok(destination.location instanceof FolderLocation, "a class instance, so reconcile replaces the reference")
  assert.equal(destination.location.directory, "/code/docs")
  assert.deepEqual(JSON.parse(JSON.stringify(destination.location)), { directory: "/code/docs" })
})
