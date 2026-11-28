// Server-side entry. This plugin has no server behavior: folder discovery,
// favorites storage, and the picker all live in the TUI part. The file exists
// so plugin discovery finds the package's main entrypoint and so the package
// loads its TUI part automatically.
import { Plugin } from "@opencode/plugin"
import { SERVER_PLUGIN_ID } from "./ids.ts"

export default Plugin.define({
  id: SERVER_PLUGIN_ID,
  setup() {
    // Nothing to do server-side.
  },
})
