import type { Context } from "@opencode/plugin/tui/context"
import type { JSX } from "@opentui/solid"
import type { FolderPickerDialogSurface } from "../picker/flow.ts"

// One macrotask of breathing room before pushing a dialog: the host is still
// dispatching the key that started the command, and a dialog pushed
// mid-dispatch can race the host's own key handling.
const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0))

/**
 * The host dialog surface the picker uses, with show/alert deferred by one
 * macrotask. set and clear stay synchronous: they apply to a dialog that is
 * already on screen.
 */
export function deferredDialog(
  host: Pick<Context["ui"]["dialog"], "show" | "set" | "clear" | "alert">,
): FolderPickerDialogSurface {
  return {
    async show(render: () => JSX.Element, onClose?: () => void) {
      await tick()
      host.show(render, onClose)
    },
    set(options) {
      host.set(options)
    },
    clear() {
      host.clear()
    },
    async alert(options) {
      await tick()
      return host.alert(options)
    },
  }
}
