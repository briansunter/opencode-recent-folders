// The package entrypoints are the contract with OpenCode's plugin loader, so
// these tests import the real default exports the host would.
import assert from "node:assert/strict"
import test from "node:test"
import { SERVER_PLUGIN_ID, TUI_PLUGIN_ID } from "../../src/ids.ts"
import { fakeHost } from "../helpers/fake-host.ts"

test("the server entry keeps its id and has no server behavior", async () => {
  const plugin = (await import("../../src/index.ts")).default
  assert.equal(plugin.id, SERVER_PLUGIN_ID)
  await plugin.setup({} as never)
})

test("the tui entry keeps its id and registers the open command", async () => {
  const plugin = (await import("../../src/tui.tsx")).default
  assert.equal(plugin.id, TUI_PLUGIN_ID)
  const fake = fakeHost()
  plugin.setup(fake.host as never)
  assert.equal(fake.layers.length, 1)
  assert.equal(fake.layers[0]?.commands?.[0]?.id, "local.recent-folders.open")
})
