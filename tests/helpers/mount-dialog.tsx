// Mounts whatever render function a fake dialog's latest show carries. A keyed
// Show re-runs (and disposes the previous child) whenever the version
// changes — the same replace-and-remount the host DialogProvider performs.
import { testRender } from "@opentui/solid"
import type { JSX } from "@opentui/solid"
import { createSignal, Show } from "solid-js"
import { settle } from "./async.ts"
import type { FakeDialog } from "./fake-dialog.ts"

export type TestRendererSetup = Awaited<ReturnType<typeof testRender>>
export type MountedDialog = {
  setup: TestRendererSetup
  syncRender: () => void
  frame: () => string
}

export async function mountLatestDialog(
  driver: FakeDialog,
  size = { width: 100, height: 44 },
): Promise<MountedDialog> {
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
  syncRender()
  await settle(5) // the input focuses on a timeout, like the host dialogs
  await setup.flush()
  return { setup, syncRender, frame: () => setup.captureCharFrame() }
}
