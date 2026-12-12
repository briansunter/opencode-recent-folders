// Server-side entry. This plugin has no server behavior: folder discovery,
// favorites storage, and the picker all live in the TUI part. The file exists
// so plugin discovery finds the package's main entrypoint and so the package
// loads its TUI part automatically.
//
// It stays at the package root because OpenCode caches each part's path when
// the plugin first loads: moving the entry would break hot reloads in already
// running instances until they restart. Everything else lives under src/.
import { Plugin } from "@opencode/plugin"
import { SERVER_PLUGIN_ID } from "./src/ids.ts"

// Exported as `{ name as default }`, never `export default <expr>`: Bun names
// the synthesized default binding after the checkout directory, so dist/ would
// differ between clones and `bun run bundle:check` would fail anywhere but a
// directory named opencode-recent-folders.
const recentFoldersServer = Plugin.define({
  id: SERVER_PLUGIN_ID,
  setup() {
    // Nothing to do server-side.
  },
})

export { recentFoldersServer as default }
