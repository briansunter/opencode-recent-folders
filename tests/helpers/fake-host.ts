// A typed fake of the narrow host port the plugin wires itself to. Every host
// interaction the plugin performs (keymap layers, toasts, navigation, dialog
// calls, session/project reads, storage writes) is recorded here.
import type { KeymapLayer } from "@opencode/plugin/tui/context"
import type { Store } from "solid-js/store"
import type { RecentFoldersHost } from "../../src/host/setup.ts"
import { fakeDialog } from "./fake-dialog.ts"

export type ToastCall = { message: string; variant?: "info" | "success" | "warning" | "error" }
export type StorageWrite = { key: string; value: unknown }

export type FakeHostOptions = {
  readonly options?: Record<string, unknown>
  readonly location?: { directory: string } | undefined
  readonly themeMode?: "dark" | "light"
  /** context.theme; read live, so tests can swap it between runs. */
  readonly theme?: unknown
  /** Seed for storage.store(key, ...): storage key -> stored value. */
  readonly storage?: Record<string, unknown>
  readonly sessions?: readonly unknown[]
  readonly sessionListError?: unknown
  readonly projects?: readonly unknown[]
  readonly projectSyncError?: unknown
  readonly formatPath?: (value: string) => string
  readonly alertError?: unknown
}

export type FakeHost = ReturnType<typeof fakeHost>

export function fakeHost(init: FakeHostOptions = {}) {
  const panel = fakeDialog()
  if (init.alertError !== undefined) {
    panel.dialog.alert = async () => {
      throw init.alertError
    }
  }
  const layers: KeymapLayer[] = []
  const toasts: ToastCall[] = []
  const navigations: unknown[] = []
  const sessionCalls: Array<{ input: unknown; options: unknown }> = []
  const projectCalls = { sync: 0, list: 0 }
  const writes: StorageWrite[] = []
  let location: { directory: string } | undefined = init.location ?? { directory: "/code/app" }
  let theme: unknown = init.theme

  const seed = init.storage ?? {}
  const storage: RecentFoldersHost["storage"] = {
    store<Value extends object>(key: string, options: { readonly initial: Value }) {
      const record = (key in seed ? seed[key] : options.initial) as Value
      const write = async (mutation: (draft: Value) => void) => {
        mutation(record)
        writes.push({ key, value: structuredClone(record) })
      }
      return [record as unknown as Store<Value>, write] as const
    },
  }

  const host: RecentFoldersHost = {
    options: init.options ?? {},
    get location() {
      return location
    },
    themeMode: init.themeMode ?? "dark",
    get theme() {
      return theme as RecentFoldersHost["theme"]
    },
    storage,
    keymap: {
      layer: factory => {
        layers.push(factory())
      },
      shortcuts: () => [],
    },
    ui: {
      dialog: panel.dialog,
      toast: { show: options => toasts.push({ message: options.message, variant: options.variant }) },
      router: { navigate: destination => navigations.push(destination) },
      format: { path: init.formatPath ?? (value => value) },
    },
    client: {
      session: {
        list: async (input, options) => {
          sessionCalls.push({ input, options })
          if (init.sessionListError !== undefined) throw init.sessionListError
          return { data: [...(init.sessions ?? [])], cursor: {} } as never
        },
      },
    },
    data: {
      project: {
        sync: async () => {
          projectCalls.sync += 1
          if (init.projectSyncError !== undefined) throw init.projectSyncError
        },
        list: () => {
          projectCalls.list += 1
          return [...(init.projects ?? [])] as never
        },
      },
    },
  }

  return {
    host,
    layers,
    toasts,
    navigations,
    dialog: panel,
    sessionCalls,
    projectCalls,
    writes,
    setTheme: (value: unknown) => {
      theme = value
    },
    setLocation: (directory: string | undefined) => {
      location = directory === undefined ? undefined : { directory }
    },
  }
}
