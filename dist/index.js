// @bun
// index.ts
import { Plugin } from "@opencode/plugin";

// src/ids.ts
var SERVER_PLUGIN_ID = "local.recent-folders";
var TUI_PLUGIN_ID = "local.recent-folders.tui";
var OPEN_COMMAND_ID = "local.recent-folders.open";
var PICKER_COMMAND_PREFIX = "local.recent-folders.picker";
var PICKER_COMMAND = {
  prev: `${PICKER_COMMAND_PREFIX}.prev`,
  next: `${PICKER_COMMAND_PREFIX}.next`,
  pageUp: `${PICKER_COMMAND_PREFIX}.page_up`,
  pageDown: `${PICKER_COMMAND_PREFIX}.page_down`,
  first: `${PICKER_COMMAND_PREFIX}.first`,
  last: `${PICKER_COMMAND_PREFIX}.last`,
  switch: `${PICKER_COMMAND_PREFIX}.switch`,
  favorite: `${PICKER_COMMAND_PREFIX}.favorite`,
  back: `${PICKER_COMMAND_PREFIX}.back`
};

// index.ts
var opencode_recent_folders_default = Plugin.define({
  id: SERVER_PLUGIN_ID,
  setup() {}
});
export {
  opencode_recent_folders_default as default
};
