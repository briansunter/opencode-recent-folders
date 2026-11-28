import assert from "node:assert/strict"
import test from "node:test"
import { singleLine } from "../../src/core/text.ts"

test("singleLine collapses whitespace and truncates with an ellipsis", () => {
  assert.equal(singleLine("  hello   world \n", 40), "hello world")
  assert.equal(singleLine("abcdef", 6), "abcdef")
  assert.equal(singleLine("abcdefg", 6), "abcde…")
  assert.equal(singleLine(undefined, 5), "")
})

test("singleLine tolerates non-strings and degenerate limits", () => {
  assert.equal(singleLine(42, 10), "42")
  assert.equal(singleLine("abcdefg", 1), "…")
  assert.equal(singleLine("   ", 5), "")
  assert.equal(singleLine(null, 5), "")
})
