import assert from "node:assert/strict"
import test from "node:test"
import { isFavorite, normalizeFavorites, toggleFolderFavorite } from "../../src/core/favorites.ts"

test("normalizeFavorites trims, deduplicates, and drops corrupt entries", () => {
  assert.deepEqual(normalizeFavorites(undefined), [])
  assert.deepEqual(normalizeFavorites("nope"), [])
  assert.deepEqual(normalizeFavorites(["/a", " /a ", "/b", "", "   ", 7, null, { path: "/c" }]), ["/a", "/b"])
})

test("isFavorite and toggleFolderFavorite add and remove without mutating", () => {
  const original = ["/a"]
  assert.equal(isFavorite(original, "/a"), true)
  assert.equal(isFavorite(original, "/b"), false)
  assert.deepEqual(toggleFolderFavorite(original, "/b"), ["/a", "/b"])
  assert.deepEqual(toggleFolderFavorite(["/a", "/b"], "/a"), ["/b"])
  assert.deepEqual(toggleFolderFavorite(original, "  "), ["/a"])
  assert.deepEqual(original, ["/a"], "the input list is never mutated")
})

test("toggleFolderFavorite trims the directory it stores", () => {
  assert.deepEqual(toggleFolderFavorite([], "  /code/app  "), ["/code/app"])
  assert.deepEqual(toggleFolderFavorite(["/code/app"], " /code/app "), [])
})

test("isFavorite tolerates corrupt storage values", () => {
  assert.equal(isFavorite({ folders: ["/a"] }, "/a"), false, "storage objects are not lists")
  assert.equal(isFavorite([null, " /a "], "/a"), true)
})
