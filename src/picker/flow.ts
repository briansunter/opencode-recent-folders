// Flow: shows the dialog, serves the switch request, and reports the outcome.

import type { KeymapLayer } from "@opencode/plugin/tui/context"
import type { JSX } from "@opentui/solid"
import { buildFolderIndex, errorMessage, normalizeFavorites } from "../core/index.ts"
import { createFolderPickerController, type FolderPickerController, type ToastFn } from "./controller.ts"
import { FolderPickerDialog } from "./view.tsx"

export type FolderPickerDialogSurface = {
  show(render: () => JSX.Element, onClose?: () => void): unknown
  set?(options: { size?: "medium" | "large" | "xlarge"; centered?: boolean }): unknown
  clear(): unknown
  alert(options: { title: string; message: string }): Promise<void>
}

export type FolderPickerDeps = {
  readonly dialog: FolderPickerDialogSurface
  readonly layer: (factory: () => KeymapLayer) => void
  readonly shortcut?: (id: string) => readonly string[] | undefined
  readonly themeMode?: string
  /** Live read of the host's resolved theme; read each time the dialog mounts. */
  readonly theme?: () => unknown
  readonly loadFolders: () => Promise<{ sessions?: unknown; projects?: unknown; truncated?: unknown }>
  readonly favorites?: () => readonly string[]
  readonly toggleFavorite?: (directory: string) => void | Promise<void>
  readonly switchFolder: (directory: string) => void | Promise<void>
  readonly current?: () => string | undefined
  readonly formatPath?: (value: string) => string
  readonly now?: () => number
  readonly toast: ToastFn
  /** Receives the picker controller once per invocation (used by tests). */
  readonly onController?: (controller: FolderPickerController) => void
}

export type FolderPickerOutcome =
  | { readonly status: "cancelled" }
  | { readonly status: "switched"; readonly directory: string }
  | { readonly status: "error"; readonly message: string; readonly directory?: string }

export async function runFolderPicker(deps: FolderPickerDeps): Promise<FolderPickerOutcome> {
  const { dialog, layer } = deps
  const toast = deps.toast
  let loaded: { sessions?: unknown; projects?: unknown; truncated?: unknown }
  try {
    loaded = await deps.loadFolders()
  } catch (error) {
    const message = errorMessage(error)
    toast({ message: `Could not load recent folders from the server: ${message}`, variant: "error" })
    return { status: "error", message }
  }
  const sessions = Array.isArray(loaded?.sessions) ? (loaded.sessions as Record<string, unknown>[]) : []
  const projects = Array.isArray(loaded?.projects) ? (loaded.projects as Record<string, unknown>[]) : []
  const favorites = normalizeFavorites(deps.favorites?.())
  // Judge emptiness by the folders that would be listed, not the raw payload:
  // the synthetic global project ("/") and records without a directory never
  // become rows, and a fresh server always reports the global project.
  if (!favorites.length && buildFolderIndex(sessions, projects).length === 0) {
    await dialog.alert({
      title: "Recent folders",
      message: "No recently opened folders were found on the connected server. Open a folder or start a session first.",
    })
    return { status: "cancelled" }
  }
  const controller = createFolderPickerController({
    sessions,
    projects,
    favorites: deps.favorites ?? (() => []),
    toggleFavorite: deps.toggleFavorite,
    truncatedAt: loaded?.truncated === true ? sessions.length : undefined,
    current: deps.current,
    formatPath: deps.formatPath,
    now: deps.now,
    toast,
  })
  deps.onController?.(controller)
  try {
    // One dialog session. onClose resolves it; Enter resolves it through a
    // controller request. Anything that replaces the dialog (another plugin,
    // a nested host dialog) ends the session and cancels the picker.
    let settleClosed: ((value: { readonly type: "closed" }) => void) | undefined
    let settled = false
    const closed = new Promise<{ readonly type: "closed" }>(resolve => {
      settleClosed = value => {
        if (settled) return
        settled = true
        resolve(value)
      }
    })
    controller.resetRequests()
    // Await the show: the host's dialog surface may yield a macrotask before
    // pushing the dialog, and its replace would reset any size set in the
    // meantime.
    await dialog.show(
      () =>
        FolderPickerDialog({
          controller,
          layer,
          shortcut: deps.shortcut,
          themeMode: deps.themeMode,
          theme: deps.theme?.(),
        }),
      () => settleClosed?.({ type: "closed" }),
    )
    dialog.set?.({ size: "large" })
    const outcome = await Promise.race([closed, controller.takeRequest()])
    if (outcome.type === "closed") return { status: "cancelled" }
    dialog.clear()
    try {
      await deps.switchFolder(outcome.directory)
    } catch (error) {
      const message = errorMessage(error)
      toast({ message: `Could not switch folders: ${message}`, variant: "error" })
      return { status: "error", directory: outcome.directory, message }
    }
    toast({
      message: `Switched to ${deps.formatPath?.(outcome.directory) ?? outcome.directory}.`,
      variant: "success",
    })
    return { status: "switched", directory: outcome.directory }
  } finally {
    controller.dispose()
  }
}
