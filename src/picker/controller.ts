// Controller: reactive picker state without any rendering. Created once per
// picker invocation, outside the dialog component, so the search query, the
// highlight, and the live favorites list survive dialog re-shows and host
// dialog replacements.
import { createEffect, createMemo, createRoot, createSignal, untrack } from "solid-js"
import {
  buildFolderIndex,
  buildFolderRows,
  errorMessage,
  type FolderEntry,
  type FolderRow,
  filterFolderEntries,
} from "../core/index.ts"

export type FolderPickerRequest = { readonly type: "switch"; readonly directory: string }

export type ToastFn = (options: { message: string; variant?: "info" | "success" | "warning" | "error" }) => void

export type FolderPickerControllerOptions = {
  readonly sessions: readonly unknown[]
  readonly projects: readonly unknown[]
  /** Reactive read of the durable favorites list (live-synced across TUIs). */
  readonly favorites: () => readonly string[]
  readonly toggleFavorite?: (directory: string) => void | Promise<void>
  /** Number of sessions scanned when discovery hit its page cap; unset when complete. */
  readonly truncatedAt?: number
  readonly formatPath?: (value: string) => string
  readonly current?: () => string | undefined
  readonly now?: () => number
  readonly toast?: ToastFn
}

export type FolderPickerController = {
  // Reactive state read by the view (and tests).
  query(): string
  setQuery(value: string): void
  titleLine(): string
  /** One-line notice under the title ("" when there is nothing to say). */
  notice(): string
  entries(): readonly FolderEntry[]
  rows(): readonly FolderRow[]
  highlightedId(): string | undefined
  highlightedRow(): FolderRow | undefined
  // Commands bound to keys (and mouse) by the view.
  move(delta: number): void
  moveFirst(): void
  moveLast(): void
  activate(): void
  activateAt(directory: string): void
  toggleFavorite(): void
  // Flow plumbing: Enter resolves the flow's pending request.
  takeRequest(): Promise<FolderPickerRequest>
  resetRequests(): void
  dispose(): void
}

export function createFolderPickerController(options: FolderPickerControllerOptions): FolderPickerController {
  return createRoot(dispose => {
    const favorites = options.favorites ?? (() => [])
    const onToggleFavorite = options.toggleFavorite
    const formatPath = options.formatPath ?? ((value: string) => value)
    const current = options.current ?? (() => undefined)
    const now = options.now ?? (() => Date.now())
    const toast = options.toast ?? (() => {})
    const index = buildFolderIndex(options.sessions, options.projects)

    const [query, setQuerySignal] = createSignal("")
    const [highlight, setHighlight] = createSignal<string | undefined>(undefined)
    const lastHighlightIndex = { value: 0 }

    // Favorites and the current location are read reactively: a ctrl+f toggle
    // (or another TUI's change, live-synced through storage) re-sorts the
    // sections immediately.
    const entries = createMemo<readonly FolderEntry[]>(() => {
      const all = buildFolderRows(index, {
        favorites: favorites(),
        now: now(),
        formatPath,
        current: current(),
      })
      return filterFolderEntries(query(), all)
    })

    const rows = createMemo<readonly FolderRow[]>(() =>
      entries().filter((entry): entry is FolderRow => entry.kind === "row"),
    )

    // Stable highlight fallback: when the filtered rows change and the
    // highlighted row disappears, keep the nearest position instead of
    // jumping unpredictably.
    createEffect(() => {
      const list = rows()
      untrack(() => {
        const wanted = highlight()
        if (list.length === 0) return
        if (wanted !== undefined && list.some(row => row.id === wanted)) return
        const fallback = list[Math.min(lastHighlightIndex.value, list.length - 1)]
        if (fallback) setHighlight(fallback.id)
      })
    })
    createEffect(() => {
      const position = rows().findIndex(row => row.id === highlight())
      if (position >= 0) lastHighlightIndex.value = position
    })

    const highlightedRow = () => rows().find(row => row.id === highlight())

    function moveToIndex(position: number) {
      const list = rows()
      if (!list.length) return
      const clamped = Math.max(0, Math.min(position, list.length - 1))
      const row = list[clamped]
      if (!row) return
      lastHighlightIndex.value = clamped
      setHighlight(row.id)
    }

    function move(delta: number) {
      const list = rows()
      if (!list.length) return
      const position = list.findIndex(row => row.id === highlight())
      const base = position < 0 ? 0 : position + delta
      const next = ((base % list.length) + list.length) % list.length
      const row = list[next]
      if (!row) return
      lastHighlightIndex.value = next
      setHighlight(row.id)
    }

    let queued: FolderPickerRequest | undefined
    let waiter: ((request: FolderPickerRequest) => void) | undefined

    function request(value: FolderPickerRequest) {
      if (waiter) {
        const resolve = waiter
        waiter = undefined
        resolve(value)
        return
      }
      queued = value
    }

    function activate() {
      const row = highlightedRow()
      if (row) request({ type: "switch", directory: row.directory })
    }

    function activateAt(directory: string) {
      const row = rows().find(entry => entry.id === directory)
      if (!row) return
      setHighlight(row.id)
      request({ type: "switch", directory: row.directory })
    }

    function toggleFavorite() {
      const row = highlightedRow()
      if (!row || typeof onToggleFavorite !== "function") return
      void Promise.resolve()
        .then(() => onToggleFavorite(row.directory))
        .catch(error => {
          toast({ message: `Could not update favorites: ${errorMessage(error)}`, variant: "error" })
        })
    }

    // Both counts follow the search filter, so the title never reports more
    // favorites than folders.
    function titleLine() {
      const list = rows()
      const count = list.length
      const favoritesCount = list.filter(row => row.favorite).length
      return `Recent folders — ${count} folder${count === 1 ? "" : "s"}${
        favoritesCount ? ` · ${favoritesCount} favorite${favoritesCount === 1 ? "" : "s"}` : ""
      }`
    }

    const truncatedAt = options.truncatedAt
    const notice = () =>
      typeof truncatedAt === "number" && truncatedAt > 0
        ? `Only the newest ${truncatedAt} ${truncatedAt === 1 ? "session was" : "sessions were"} scanned; older folders may be missing.`
        : ""

    return {
      query: () => query(),
      setQuery: (value: string) => setQuerySignal(String(value ?? "")),
      titleLine,
      notice,
      entries,
      rows,
      highlightedId: () => highlight(),
      highlightedRow,
      move,
      moveFirst: () => moveToIndex(0),
      moveLast: () => moveToIndex(rows().length - 1),
      activate,
      activateAt,
      toggleFavorite,
      takeRequest() {
        if (queued !== undefined) {
          const value = queued
          queued = undefined
          return Promise.resolve(value)
        }
        return new Promise<FolderPickerRequest>(resolve => {
          waiter = resolve
        })
      },
      resetRequests() {
        queued = undefined
        waiter = undefined
      },
      dispose,
    }
  })
}
