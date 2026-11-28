// The dialog's keymap commands, separated from the view so tests can drive the
// exact same functions the keymap binds.
import { PICKER_COMMAND } from "../ids.ts"
import type { FolderPickerController } from "./controller.ts"

export type FolderPickerCommand = {
  readonly id: string
  readonly title: string
  readonly group: string
  readonly bind: string
  // biome-ignore lint/suspicious/noConfusingVoidType: void is the host command contract
  readonly run: () => boolean | undefined | void
}

/** Escape returns false ("not handled") so the host's dialog layer closes the picker. */
export function folderPickerCommands(c: FolderPickerController): readonly FolderPickerCommand[] {
  return [
    { id: PICKER_COMMAND.prev, title: "Previous folder", group: "Recent Folders", bind: "up", run: () => c.move(-1) },
    { id: PICKER_COMMAND.next, title: "Next folder", group: "Recent Folders", bind: "down", run: () => c.move(1) },
    { id: PICKER_COMMAND.pageUp, title: "Page up", group: "Recent Folders", bind: "pageup", run: () => c.move(-10) },
    {
      id: PICKER_COMMAND.pageDown,
      title: "Page down",
      group: "Recent Folders",
      bind: "pagedown",
      run: () => c.move(10),
    },
    {
      id: PICKER_COMMAND.first,
      title: "First folder",
      group: "Recent Folders",
      bind: "home",
      run: () => c.moveFirst(),
    },
    { id: PICKER_COMMAND.last, title: "Last folder", group: "Recent Folders", bind: "end", run: () => c.moveLast() },
    {
      id: PICKER_COMMAND.switch,
      title: "Switch folder",
      group: "Recent Folders",
      bind: "enter",
      run: () => c.activate(),
    },
    {
      id: PICKER_COMMAND.favorite,
      title: "Toggle favorite",
      group: "Recent Folders",
      bind: "ctrl+f",
      run: () => c.toggleFavorite(),
    },
    { id: PICKER_COMMAND.back, title: "Close", group: "Recent Folders", bind: "escape", run: () => false },
  ]
}

/** Footer hints under the list, in display order. */
export const FOOTER_ACTIONS: readonly { readonly id: string; readonly bind: string; readonly title: string }[] = [
  { id: PICKER_COMMAND.switch, bind: "enter", title: "switch" },
  { id: PICKER_COMMAND.favorite, bind: "ctrl+f", title: "favorite" },
  { id: PICKER_COMMAND.back, bind: "escape", title: "close" },
]
