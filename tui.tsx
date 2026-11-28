// TUI entry. OpenCode loads this as the package's "./tui" export; the wiring
// itself lives in src/host/setup.ts so it can be tested with a fake host.
// Passing the real Context to setupRecentFolders is what proves the port and
// the host API stay in sync.
//
// It stays at the package root because OpenCode caches each part's path when
// the plugin first loads: moving the entry would break hot reloads in already
// running instances until they restart. Everything else lives under src/.
import { Plugin } from "@opencode/plugin/tui"
import { setupRecentFolders } from "./src/host/setup.ts"
import { TUI_PLUGIN_ID } from "./src/ids.ts"

export default Plugin.define({
  id: TUI_PLUGIN_ID,
  setup(context) {
    setupRecentFolders(context)
  },
})
