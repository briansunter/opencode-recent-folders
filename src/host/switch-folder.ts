import type { Context, Destination } from "@opencode/plugin/tui/context"
import { FolderLocation } from "../core/index.ts"

/**
 * Folder switching. The home route's `location` is not part of the documented
 * Destination type even though the host router accepts it (the built-in open
 * menu and worktree flows navigate with one), hence the cast. FolderLocation
 * is a class instance on purpose: the router applies navigations through
 * Solid's reconcile, which mutates plain objects in place, so a plain
 * `{ directory }` would leave the route's location reference unchanged on a
 * home → home switch — the Home screen effect would never re-run and the new
 * directory would never sync. A class instance cannot be wrapped, so reconcile
 * replaces the reference every time and the location provider performs the
 * same set + server sync the built-ins trigger with their direct location.set
 * call.
 */
export function createFolderSwitcher(router: Pick<Context["ui"]["router"], "navigate">) {
  return (directory: string): void => {
    router.navigate({ type: "home", location: new FolderLocation(directory) } as unknown as Destination)
  }
}
