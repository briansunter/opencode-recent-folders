import assert from "node:assert/strict"
import test from "node:test"
import { bindFromOption, DEFAULT_FOLDERS_BIND } from "../../src/host/options.ts"

test("bindFromOption keeps a trimmed custom binding", () => {
  assert.equal(bindFromOption("ctrl+alt+f", DEFAULT_FOLDERS_BIND), "ctrl+alt+f")
  assert.equal(bindFromOption("  ctrl+alt+f  ", DEFAULT_FOLDERS_BIND), "ctrl+alt+f")
})

test("bindFromOption honors false and falls back for everything else", () => {
  assert.equal(bindFromOption(false, DEFAULT_FOLDERS_BIND), false, "false disables the automatic binding")
  assert.equal(bindFromOption(undefined, DEFAULT_FOLDERS_BIND), DEFAULT_FOLDERS_BIND)
  assert.equal(bindFromOption("", DEFAULT_FOLDERS_BIND), DEFAULT_FOLDERS_BIND)
  assert.equal(bindFromOption("   ", DEFAULT_FOLDERS_BIND), DEFAULT_FOLDERS_BIND)
  assert.equal(bindFromOption(true, DEFAULT_FOLDERS_BIND), DEFAULT_FOLDERS_BIND)
  assert.equal(bindFromOption(7, DEFAULT_FOLDERS_BIND), DEFAULT_FOLDERS_BIND)
})

test("the default binding matches the documented <leader>f", () => {
  assert.equal(DEFAULT_FOLDERS_BIND, "<leader>f")
})
