// Stable identifiers. Users bind, rebind, or disable commands by these IDs in
// ~/.config/opencode/cli.json, and the plugin ids gate enable/disable
// patterns, so they must never change silently. tests/ids.test.ts pins the
// literal values.

/** Server part id (`Plugin.define` in src/index.ts). */
export const SERVER_PLUGIN_ID = "local.recent-folders"

/** TUI part id (`Plugin.define` in src/tui.tsx). */
export const TUI_PLUGIN_ID = "local.recent-folders.tui"

/** Palette/slash command that opens the picker. */
export const OPEN_COMMAND_ID = "local.recent-folders.open"

/** Prefix shared by every command the dialog binds. */
export const PICKER_COMMAND_PREFIX = "local.recent-folders.picker"

/** Commands bound only while the picker dialog is mounted. */
export const PICKER_COMMAND = {
  prev: `${PICKER_COMMAND_PREFIX}.prev`,
  next: `${PICKER_COMMAND_PREFIX}.next`,
  pageUp: `${PICKER_COMMAND_PREFIX}.page_up`,
  pageDown: `${PICKER_COMMAND_PREFIX}.page_down`,
  first: `${PICKER_COMMAND_PREFIX}.first`,
  last: `${PICKER_COMMAND_PREFIX}.last`,
  switch: `${PICKER_COMMAND_PREFIX}.switch`,
  favorite: `${PICKER_COMMAND_PREFIX}.favorite`,
  back: `${PICKER_COMMAND_PREFIX}.back`,
} as const
