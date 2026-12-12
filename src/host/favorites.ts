import type { Context } from "@opencode/plugin/tui/context"
import { toggleFolderFavorite } from "../core/index.ts"

/** Durable storage key; favorites survive restarts and live-sync across TUIs. */
export const FAVORITES_KEY = "favorites"

type FavoritesState = { folders: string[] }

/**
 * Favorites in plugin storage: persisted to disk and live-synced across
 * running TUIs, so a ctrl+f in one window re-sorts the list in every other
 * one. Every write normalizes what is stored, keeping corrupt values out.
 */
export function createFavoritesStore(storage: Pick<Context["storage"], "store">) {
  const [favorites, setFavorites] = storage.store<FavoritesState>(FAVORITES_KEY, {
    initial: { folders: [] },
  })
  return {
    /** Reactive read for the picker's controller. */
    // A hand-edited or corrupt store may hold null; the controller
    // normalizes whatever list comes back.
    favorites: () => (favorites as FavoritesState | null | undefined)?.folders ?? [],
    toggleFavorite: async (directory: string) => {
      await setFavorites(draft => {
        draft.folders = toggleFolderFavorite(draft.folders, directory)
      })
    },
  }
}
