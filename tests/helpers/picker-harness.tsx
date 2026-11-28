// Real-UI harness: runs the actual picker flow, mounts the actual dialog JSX
// through @opentui/solid's test renderer, and exposes the same keymap commands
// the host keymap would run. Individual test files assert on rendered frames,
// flow outcomes, and host calls.
import { testRender } from "@opentui/solid"
import type { JSX } from "@opentui/solid"
import type { KeymapLayer } from "@opencode/plugin/tui/context"
import { createSignal, Show } from "solid-js"
import { toggleFolderFavorite } from "../../src/core/index.ts"
import { runFolderPicker, type FolderPickerDeps, type FolderPickerOutcome } from "../../src/picker/flow.ts"
import { fakeDialog, type FakeDialog } from "./fake-dialog.ts"
import { DAY, HOUR, NOW, session } from "./fixtures.ts"

export type TestRendererSetup = Awaited<ReturnType<typeof testRender>>
export type ToastRecord = { message: string; variant?: string }

/** Sessions/projects behind the UI fixture: four folders over three days. */
export const uiSessions = () => [
  session("ses_a", "/code/app", { updated: NOW - 60_000 }, "Fix login bug"),
  session("ses_b", "/code/docs", { updated: NOW - 26 * HOUR }, "Write docs"),
  session("ses_c", "/code/old", { updated: NOW - 3 * DAY }, "Old refactor"),
]
export const uiProjects = () => [{ canonical: "/code/empty", name: "empty project", time: { active: NOW - 5 * DAY } }]

export type FolderPickerHarness = {
  driver: FakeDialog
  first: { kind: string }
  layers: KeymapLayer[]
  switched: string[]
  toggled: string[]
  toasts: ToastRecord[]
  done: Promise<FolderPickerOutcome>
  setup: TestRendererSetup
  runBind: (bind: string) => unknown
  syncRender: () => void
  frame: () => string
}

export const settle = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

export async function startPicker(
  overrides: Partial<FolderPickerDeps> = {},
  size = { width: 100, height: 44 },
): Promise<FolderPickerHarness> {
  const driver = fakeDialog()
  const layers: KeymapLayer[] = []
  const switched: string[] = []
  const toggled: string[] = []
  const toasts: ToastRecord[] = []
  // A signal, like the real storage store: the controller's memo must re-run
  // when a toggle changes the favorites.
  const [favoriteFolders, setFavoriteFolders] = createSignal<string[]>([])
  const deps: FolderPickerDeps = {
    dialog: driver.dialog,
    layer: factory => {
      layers.push(factory())
    },
    shortcut: () => undefined,
    loadFolders: async () => ({ sessions: uiSessions(), projects: uiProjects() }),
    favorites: () => favoriteFolders(),
    toggleFavorite: async (directory: string) => {
      toggled.push(directory)
      setFavoriteFolders(current => toggleFolderFavorite(current, directory))
    },
    switchFolder: async (directory: string) => {
      switched.push(directory)
    },
    current: () => "/code/app",
    formatPath: value => value,
    now: () => NOW,
    toast: options => toasts.push(options),
    ...overrides,
  }
  const done = runFolderPicker(deps)

  // Remount bridge: the flow hands its render function to dialog.show; the
  // test renderer displays whatever the latest show carries. A keyed Show
  // re-runs (and disposes the previous child) whenever the version changes —
  // the same replace-and-remount the host DialogProvider performs.
  let currentRender: (() => JSX.Element) | undefined
  const [version, bumpVersion] = createSignal(0)
  const syncRender = () => {
    currentRender = driver.currentShow()?.render as (() => JSX.Element) | undefined
    bumpVersion(value => value + 1)
  }
  const setup = await testRender(
    () => (
      <Show when={version()} keyed fallback={<box />}>
        {/* The parameter matters: Solid only re-invokes children callbacks
            that accept the keyed value, so only these remount on every
            truthy->truthy change (a zero-arg closure would run once). */}
        {(_version: number) => currentRender?.() ?? <box />}
      </Show>
    ),
    size,
  )
  // Some flows never push a dialog (load failure); don't wait forever on those.
  const first = (await Promise.race([driver.next(), settle(25).then(() => ({ kind: "none" }))])) as {
    kind: string
  }
  if (first.kind === "show") {
    syncRender()
    await settle(5) // the input focuses on a timeout, like the host dialogs
    await setup.flush()
  }

  const runBind = (bind: string) => {
    for (let index = layers.length - 1; index >= 0; index--) {
      const command = layers[index]?.commands?.find(entry => entry.bind === bind)
      if (command) return command.run()
    }
    throw new Error(`no command bound to ${bind}`)
  }
  return {
    driver,
    first,
    layers,
    switched,
    toggled,
    toasts,
    done,
    setup,
    runBind,
    syncRender,
    frame: () => setup.captureCharFrame(),
  }
}
