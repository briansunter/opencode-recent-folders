import assert from "node:assert/strict"
import test from "node:test"
import { createFavoritesStore, FAVORITES_KEY } from "../../src/host/favorites.ts"
import { fakeHost } from "../helpers/fake-host.ts"

test("favorites restore from storage and persist through the store setter", async () => {
  const fake = fakeHost({ storage: { [FAVORITES_KEY]: { folders: ["/code/app"] } } })
  const favorites = createFavoritesStore(fake.host.storage)
  assert.deepEqual(favorites.favorites(), ["/code/app"], "a fresh setup starts from the stored list")
  await favorites.toggleFavorite("/code/docs")
  await favorites.toggleFavorite("/code/app")
  assert.deepEqual(favorites.favorites(), ["/code/docs"])
  assert.deepEqual(fake.writes, [
    { key: FAVORITES_KEY, value: { folders: ["/code/app", "/code/docs"] } },
    { key: FAVORITES_KEY, value: { folders: ["/code/docs"] } },
  ])
})

test("stored favorites are normalized on write", async () => {
  const fake = fakeHost({ storage: { [FAVORITES_KEY]: { folders: ["  /a  ", "/a", 7, null] } } })
  const favorites = createFavoritesStore(fake.host.storage)
  await favorites.toggleFavorite("/b")
  assert.deepEqual(favorites.favorites(), ["/a", "/b"])
})

test("a null stored value reads as no favorites", () => {
  const fake = fakeHost({ storage: { [FAVORITES_KEY]: null } })
  const favorites = createFavoritesStore(fake.host.storage)
  assert.deepEqual(favorites.favorites(), [])
})

test("the storage key is a stable user-data contract", () => {
  assert.equal(FAVORITES_KEY, "favorites")
})
