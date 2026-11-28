# OpenCode Recent Folders

[![CI](https://github.com/briansunter/opencode-recent-folders/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/briansunter/opencode-recent-folders/actions/workflows/ci.yml)

**Jump back into any folder you worked in recently — and start a new session there.**

`/folders` (default `<leader>f`) opens a picker of recently opened folders:

- **★ Favorites** pinned at the top — press `ctrl+f` on any folder to pin or unpin it;
- **Today**, **Yesterday**, then one section per day ("Wed, Oct 14"), newest activity first;
- the folder you are in right now is marked `●`;
- **Enter** switches OpenCode to the highlighted folder: the TUI navigates home to it and
  syncs the location with the server, exactly like the built-in open menu — ready for a new
  session in that directory.

Uses only documented OpenCode **2.0** plugin APIs: a TUI keymap command, the custom-JSX
`ui.dialog.show` surface, durable plugin storage, `client.session.list` cursor pagination,
the TUI data caches, and `ui.router.navigate`. No V1 hooks, legacy SDK, filesystem IPC, or
extra credentials. Tested with OpenCode **2.0.30**.

## Install

### From a local checkout (verified)

```sh
git clone https://github.com/briansunter/opencode-recent-folders.git
ln -s "$(pwd)/opencode-recent-folders" ~/.config/opencode/plugins/recent-folders
opencode reload
```

Requires **OpenCode 2.0**, not V1. Check with `opencode --version`. There is nothing to add to
`cli.json` and no dependencies to install by hand: the package ships both entrypoints (a no-op
server plugin and the TUI plugin), and OpenCode provides the Solid/OpenTUI runtime.

### From GitHub

```sh
opencode plugin add github:briansunter/opencode-recent-folders
opencode reload
```

> **OpenCode 2.3.x:** GitHub installs are unpacked under `node_modules`, where the TUI host
> does not apply its Solid JSX transform, so the picker fails to load (the command never
> appears). This affects the previous release too; use the local checkout above on 2.3.x.

Use either the local checkout or the GitHub installation, not both.

## Use

In an OpenCode TUI, press **`<leader>f`** (default leader is `ctrl+x`, so `ctrl+x f`), run
**Open recent folders** from the command palette (`ctrl+p`), or type `/folders`
(alias `/recent`).

| Key | Action |
| --- | --- |
| `up` / `down` | Move the highlight (headers are skipped; the list wraps) |
| `pageup` / `pagedown` | Move ten rows at a time |
| `home` / `end` | First / last folder |
| `enter` | Switch OpenCode to the highlighted folder |
| `ctrl+f` | Pin or unpin the highlighted folder as a favorite |
| `escape` | Close without switching |

Typing filters live on the folder path, the last session title, and the project name;
space-separated terms must all match. Every key binding is a named command
(`local.recent-folders.picker.*`) and can be rebound by ID.

### What counts as "recent"

The picker asks the connected server for the newest sessions (cursor-paginated, capped at the
1000 most recent — child/subagent sessions included, since they mark activity in their folder)
and merges the project list for folders that were opened without a session. Each folder shows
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
| The command is missing | Run `opencode plugin list`, then `opencode reload`; reopen the TUI so the `./tui` entrypoint loads. On OpenCode 2.3.x, GitHub installs fail this way — install the local checkout instead (see [Install](#install)). |
| "No recently opened folders were found…" | The server really has no sessions or projects yet. Open a folder or start a session first, then run `/folders` again. |
| "Could not load recent folders from the server: …" | The discovery request failed or timed out (15s). Check the connection and run `/folders` again. |
| "Could not switch folders: …" | The location sync failed. The message is the server's error; check the connection and retry. |
| A favorite points at a deleted folder | Still listed (favorites persist); pressing Enter surfaces the server's error instead of switching. `ctrl+f` unpins it. |

## Local development

```sh
git clone https://github.com/briansunter/opencode-recent-folders.git
cd opencode-recent-folders
bun install       # dev-only dependencies (plugin types, OpenTUI peers, Biome)
bun run check     # typecheck + lint/format check + tests — the same gate CI runs
bun test          # all tests (bunfig.toml preloads the Solid JSX transform)
bun run typecheck # tsc --noEmit against the @opencode/plugin 2.0.30 types
bun run lint      # Biome lint + format check
bun run lint:fix  # apply the Biome fixes
```

To load the checkout instead, symlink it into OpenCode's plugin directory and reload:

```sh
mkdir -p ~/.config/opencode/plugins
ln -s "$(pwd)" ~/.config/opencode/plugins/recent-folders
opencode reload
```

Use either the GitHub installation or the local symlink, not both.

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
│             deferred dialog, durable favorites, 15s-bounded discovery with a
│             project-cache fallback, navigation, one-flow-at-a-time gate, options
└── ids.ts    stable plugin and command IDs (pinned by tests/ids.test.ts)
index.ts      no-op server entry; the package's "." export
tui.tsx       TUI entry; the package's "./tui" export, passes the real context
              to setupRecentFolders
```

The two entries stay at the package root because OpenCode caches each part's path when the
plugin first loads: moving them would break hot reloads in already running instances until
they restart. Everything they wire together lives under `src/`.

The host port (`RecentFoldersHost` in `src/host/setup.ts`) is a narrow slice of
`@opencode/plugin/tui`'s context. `src/tui.tsx` hands it the real `Context`, so the
compiler checks the two stay in sync, while the tests build the same shape from a fake
and exercise the wiring without a running OpenCode.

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
reporting, and the actual entrypoints the package exports.

## License

[MIT](LICENSE) © 2026 Brian Sunter. Free to use, modify, and redistribute, including
commercially, with the license notice retained.
