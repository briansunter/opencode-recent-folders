import assert from "node:assert/strict"
import test from "node:test"
import { OPEN_COMMAND_ID, PICKER_COMMAND, PICKER_COMMAND_PREFIX, SERVER_PLUGIN_ID, TUI_PLUGIN_ID } from "../src/ids.ts"

// These literals are a user-facing contract: cli.json keybinds name command
// IDs, and plugin enable/disable patterns name plugin IDs. Renaming one breaks
// existing configurations, so the values are pinned here on purpose.
test("plugin ids are stable", () => {
  assert.equal(SERVER_PLUGIN_ID, "local.recent-folders")
  assert.equal(TUI_PLUGIN_ID, "local.recent-folders.tui")
})

test("command ids are stable", () => {
  assert.equal(OPEN_COMMAND_ID, "local.recent-folders.open")
  assert.equal(PICKER_COMMAND_PREFIX, "local.recent-folders.picker")
  assert.deepEqual(PICKER_COMMAND, {
    prev: "local.recent-folders.picker.prev",
    next: "local.recent-folders.picker.next",
    pageUp: "local.recent-folders.picker.page_up",
    pageDown: "local.recent-folders.picker.page_down",
    first: "local.recent-folders.picker.first",
    last: "local.recent-folders.picker.last",
    switch: "local.recent-folders.picker.switch",
    favorite: "local.recent-folders.picker.favorite",
    back: "local.recent-folders.picker.back",
  })
})
