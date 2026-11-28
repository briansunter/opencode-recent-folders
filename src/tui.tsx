// TUI entry. OpenCode loads this as the package's "./tui" export; the wiring
// itself lives in src/host/setup.ts so it can be tested with a fake host.
// Passing the real Context to setupRecentFolders is what proves the port and
// the host API stay in sync.
import { Plugin } from "@opencode/plugin/tui"
import { setupRecentFolders } from "./host/setup.ts"
import { TUI_PLUGIN_ID } from "./ids.ts"

export default Plugin.define({
  id: TUI_PLUGIN_ID,
  setup(context) {
    setupRecentFolders(context)
  },
})
