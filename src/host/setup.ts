// Host wiring: everything that touches OpenCode's TUI APIs. The pure logic in
// src/core and the dialog in src/picker stay host-agnostic; this module maps
// the narrow RecentFoldersHost port onto them, so the wiring is testable with
// a fake host and the compiler still checks it against the real Context.
import type { Context } from "@opencode/plugin/tui/context"
import { errorMessage } from "../core/index.ts"
import { OPEN_COMMAND_ID } from "../ids.ts"
import { runFolderPicker } from "../picker/flow.ts"
import { deferredDialog } from "./dialog.ts"
import { createFlowGate } from "./exclusive.ts"
import { createFavoritesStore } from "./favorites.ts"
import { loadFolders } from "./load-folders.ts"
import { bindFromOption, DEFAULT_FOLDERS_BIND, FOLDERS_BIND_OPTION } from "./options.ts"
import { createFolderSwitcher } from "./switch-folder.ts"

/**
 * The slice of the TUI plugin context this plugin uses. A real Context
 * satisfies it, so the compiler checks the entry wiring in tui.tsx, while
 * tests build the same shape from plain fakes.
 */
export type RecentFoldersHost = Pick<Context, "options" | "location" | "themeMode"> &
  Partial<Pick<Context, "theme">> & {
    readonly storage: Pick<Context["storage"], "store">
    readonly keymap: Pick<Context["keymap"], "layer" | "shortcuts">
    readonly ui: {
      readonly dialog: Pick<Context["ui"]["dialog"], "show" | "set" | "clear" | "alert">
      readonly toast: Pick<Context["ui"]["toast"], "show">
      readonly router: Pick<Context["ui"]["router"], "navigate">
      readonly format: Pick<Context["ui"]["format"], "path">
    }
    readonly client: { readonly session: Pick<Context["client"]["session"], "list"> }
    readonly data: { readonly project: Pick<Context["data"]["project"], "sync" | "list"> }
  }

export function setupRecentFolders(host: RecentFoldersHost): void {
  const favorites = createFavoritesStore(host.storage)
  // Bound through host.* at call time: `location` must stay a live read, and
  // every host method keeps its receiver.
  const dialog = deferredDialog(host.ui.dialog)
  const layer = (factory: Parameters<Context["keymap"]["layer"]>[0]) => host.keymap.layer(factory)
  const shortcut = (id: string) => host.keymap.shortcuts(id)
  const switchFolder = createFolderSwitcher(host.ui.router)
  const runExclusively = createFlowGate(error => {
    host.ui.toast.show({ message: errorMessage(error), variant: "error" })
  })

  const picker = () =>
    runFolderPicker({
      dialog,
      layer,
      shortcut,
      themeMode: host.themeMode,
      theme: () => host.theme,
      loadFolders: () =>
        loadFolders({
          listSessions: (input, requestOptions) => host.client.session.list(input, requestOptions),
          projectSync: () => host.data.project.sync(),
          projectList: () => host.data.project.list(),
        }),
      favorites: favorites.favorites,
      toggleFavorite: favorites.toggleFavorite,
      switchFolder,
      current: () => host.location?.directory,
      formatPath: value => host.ui.format.path(value),
      now: () => Date.now(),
      toast: options => host.ui.toast.show(options),
    })

  host.keymap.layer(() => ({
    mode: "global",
    commands: [
      {
        id: OPEN_COMMAND_ID,
        title: "Open recent folders",
        description:
          "Pick a recently opened folder (favorites pinned on top, grouped by day) and switch OpenCode to it.",
        group: "Recent Folders",
        palette: true,
        // "folders"/"recent" are free; the built-in open menu owns
        // "open"/"projects"/"project", so those are deliberately not used.
        slash: { name: "folders", aliases: ["recent"] },
        suggested: true,
        bind: bindFromOption(host.options[FOLDERS_BIND_OPTION], DEFAULT_FOLDERS_BIND),
        run: runExclusively(picker),
      },
    ],
  }))
}
