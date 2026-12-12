# OpenCode Recent Folders

[![CI](https://github.com/briansunter/opencode-recent-folders/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/briansunter/opencode-recent-folders/actions/workflows/ci.yml)

**Jump back into any folder you worked in recently — and start a new session there.**

`/folders` (default `<leader>f`) opens a picker of recently opened folders:

- **★ Favorites** pinned at the top — press `ctrl+f` on any folder to pin or unpin it;
- **Today**, **Yesterday**, then one section per day ("Wed, Oct 14"), newest activity first;
- the folder you are in right now is marked `●`;
- colors follow your OpenCode theme (with a built-in light/dark palette as the fallback);
- **Enter** switches OpenCode to the highlighted folder: the TUI navigates home to it and
  syncs the location with the server, exactly like the built-in open menu — ready for a new
  session in that directory.

Uses documented OpenCode **2.0** plugin APIs: a TUI keymap command, the custom-JSX
`ui.dialog.show` surface, durable plugin storage, `client.session.list` cursor pagination,
the TUI data caches, and `ui.router.navigate` (with the home route's `location` field, which the
host accepts but does not document; see [How it works](#how-it-works)). No V1 hooks, legacy SDK, filesystem IPC, or
extra credentials. Tested with OpenCode **2.3.2**.

## Install

```sh
opencode plugin add github:briansunter/opencode-recent-folders
opencode reload
```

Requires **OpenCode 2.3 or later** (tested with 2.3.2), not V1: from 0.2.0 the package declares OpenTUI 0.8+ as its peer, which older 2.x releases do not ship. On an older OpenCode 2, install the last 0.1.x build (`github:briansunter/opencode-recent-folders#00e3d61`). Check with `opencode --version`. There is nothing to add to
`cli.json` and no dependencies to install by hand: the package ships precompiled entrypoints (a
no-op server plugin and the TUI plugin), and OpenCode provides the Solid/OpenTUI runtime. The
install needs no build step.

### From a local checkout

To run a checkout instead (development), symlink it into OpenCode's plugin directory:

```sh
git clone https://github.com/briansunter/opencode-recent-folders.git
cd opencode-recent-folders
bun install
bun run bundle     # compiles dist/, the files OpenCode loads
ln -s "$(pwd)" ~/.config/opencode/plugins/recent-folders
opencode reload
```

Use either the GitHub installation or the local symlink, not both.

## Use

In an OpenCode TUI, press **`<leader>f`** (default leader is `ctrl+x`, so `ctrl+x f`), run
**Open recent folders** from the command palette (`ctrl+p`), or type `/folders`
(alias `/recent`).

| Key | Action |
| --- | --- |
| `up` / `down` | Move the highlight (headers are skipped; the list wraps) |
| `pageup` / `pagedown` | Move ten rows at a time |
| `home` / `end` | First / last folder |
| `enter` / left click | Switch OpenCode to the highlighted (or clicked) folder. Right/middle clicks and drags never switch |
| `ctrl+f` | Pin or unpin the highlighted folder as a favorite |
| `escape` | Close without switching |

Typing filters live on the folder path, the last session title, and the project name;
space-separated terms must all match. Every key binding is a named command
(`local.recent-folders.picker.*`) and can be rebound by ID.

### What counts as "recent"

The picker asks the connected server for the newest sessions (cursor-paginated, capped at the
1000 most recent — child/subagent sessions included, since they mark activity in their folder)
and merges the project list for folders that were opened without a session. When the cap cuts
the scan short, the picker says so under its title; folders older than that only appear if they
are favorites or known projects. Each folder shows
its session count, the title of its most recent session, the project name, and when it was
last active. Favorites persist in plugin storage, so they survive restarts and stay in sync
across running TUIs.

## Configuration

Rebind or disable by command ID in `~/.config/opencode/cli.json` (merge; don't replace your
other settings):

```json
{
  "keybinds": {
    "local.recent-folders.open": "ctrl+alt+f"
  }
}
```

Or set the default binding where the plugin is configured:

```jsonc
{
  "plugins": [
    {
      "package": "github:briansunter/opencode-recent-folders",
      "options": { "foldersBind": "<leader>o" }
    }
  ]
}
```

`false` disables the automatic binding; the command stays in the palette and slash completion.
Inside the picker, keys are registered in the host's **modal** keymap mode, so they apply only
while the dialog is open and never leak to the background or other dialogs.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| The command is missing | Run `opencode plugin list`, then `opencode reload`; reopen the TUI so the `./tui` entrypoint loads. |
| "No recently opened folders were found…" | The server really has no sessions or projects yet. Open a folder or start a session first, then run `/folders` again. |
| "Could not load recent folders from the server: …" | The session list failed or did not finish within 15s. Check the connection and run `/folders` again. (A slow or failed project refresh does not cause this: the picker opens with the cached projects.) |
| "Could not switch folders: …" | The TUI rejected the navigation. Once navigation succeeds, OpenCode syncs the new location with the server on its own, so a sync failure shows as OpenCode's error, not this plugin's. |
| A favorite points at a deleted folder | Still listed (favorites persist), because the plugin never checks the filesystem. `ctrl+f` unpins it. |

## Local development

```sh
git clone https://github.com/briansunter/opencode-recent-folders.git
cd opencode-recent-folders
bun install        # dev-only dependencies (plugin types, OpenTUI peers, Biome)
bun run check      # typecheck + lint + bundle staleness + tests — the CI gate
bun run bundle     # rebuild dist/ after changing src/ or an entry
bun test           # tests only (bunfig.toml preloads the Solid JSX transform)
bun run typecheck  # tsc --noEmit against the @opencode/plugin 2.3.2 types
bun run lint       # Biome lint + format check
bun run lint:fix   # apply the Biome fixes
```

OpenCode loads `dist/`, never `src/`: run `bun run bundle` after a change, then reload the TUI.
`bun run check` rebuilds and fails if `dist/` drifted from the sources, so a stale bundle cannot
be committed. Never name a package script `build`, `prepare`, `install`, `postinstall`, or
`prepack`: pacote runs `npm install` inside the clone for those when installing a git
dependency, and OpenCode 2.3.x's bundled npm fails that step. That is why the script is
`bundle` and the compiled output is committed.

### Releasing

Bump `version` in package.json, run `bun run bundle`, commit (with the rebuilt `dist/` and any
`bun.lock` change), run `bun run check` (it compares `dist/` with the commit), push master, then tag and publish:
`git tag vX.Y.Z && git push origin vX.Y.Z && gh release create vX.Y.Z --notes "…"`.
GitHub installs track master, so the tag marks a release without changing the install path.

### How it works

```text
src/
├── core/     pure logic, no host APIs: error text, relative times, favorites,
│             folder index (sessions + projects), row building and filtering,
│             cursor-paginated session discovery, the FolderLocation contract
├── picker/   the dialog: controller.ts (reactive state, no rendering),
│             commands.ts (modal keymap), view.tsx (Solid JSX), flow.ts
│             (load → show → wait for switch or close → clear → switch → toast)
├── host/     everything that touches OpenCode's TUI APIs: the host port type,
│             deferred dialog, durable favorites, 15s-bounded load (discovery and
│             project sync in parallel, cache fallback), navigation,
│             one-flow-at-a-time gate, options
└── ids.ts    stable plugin and command IDs (pinned by tests/ids.test.ts)
index.ts      no-op server entry, the build input for dist/index.js
tui.tsx       TUI entry, the build input for dist/tui.js; hands the real context
              to setupRecentFolders

scripts/build.ts  compiles both entries with the host's Solid JSX transform
dist/             committed build output; package exports and installs use it
```

`dist/` is what OpenCode loads. The host applies its Solid JSX transform only to plugin sources
outside `node_modules`, and installed packages live inside `node_modules`, so the TUI entry is
compiled at bundle time instead of load time. The two entries stay at the package root because
OpenCode caches each part's path when the plugin first loads: moving them would break hot
reloads in already running instances until they restart.

The host port (`RecentFoldersHost` in `src/host/setup.ts`) is a narrow slice of
`@opencode/plugin/tui`'s context. `tui.tsx` hands it the real `Context`, so the compiler
checks the two stay in sync, while the tests build the same shape from a fake and exercise
the wiring without a running OpenCode.

One implementation detail worth knowing: the `location` passed to `navigate` is a
`FolderLocation` **class instance**, not a plain object. The TUI router applies navigations
through Solid's `reconcile`, which mutates plain objects in place — on a home → home switch a
plain object would leave the route's location reference unchanged, so the Home screen effect
would never re-run and the new directory would never sync. A class instance cannot be wrapped,
so reconcile replaces the reference every time and the location provider performs the same
set + server sync the built-in open menu triggers with its direct `location.set` call.

### Tests

`tests/core` covers every pure module with `node:test`. `tests/picker` drives the controller,
the keymap commands, and the flow directly, and mounts the real dialog through OpenTUI's test
renderer: typing in the real search input, clicking a row with the mouse, theme colors,
scrolling in a short terminal, and re-shows that keep the query and favorites. `tests/host`
runs the real wiring against a typed fake host — command → gate → discovery → dialog →
`ctrl+f` persistence → Enter → `router.navigate` → toast — plus the busy guard, error
reporting, the compiled `dist/` entries, and the actual entrypoints the package exports.
`bun run check` also rebuilds `dist/` and fails if it does not match the sources.

## License

[MIT](LICENSE) © 2026 Brian Sunter. Free to use, modify, and redistribute, including
commercially, with the license notice retained.
