// The package entrypoints are the contract with OpenCode's plugin loader, so
// these tests import the real default exports the host would.
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { SERVER_PLUGIN_ID, TUI_PLUGIN_ID } from "../../src/ids.ts"
import { fakeHost } from "../helpers/fake-host.ts"

const packageRoot = new URL("../../", import.meta.url)

test("the package exports point at the entrypoints OpenCode loads", () => {
  const pkg = JSON.parse(readFileSync(new URL("package.json", packageRoot), "utf8")) as {
    exports: Record<string, string>
  }
  assert.equal(pkg.exports["."], "./dist/index.js")
  assert.equal(pkg.exports["./tui"], "./dist/tui.js")
  for (const target of [pkg.exports["."], pkg.exports["./tui"]]) {
    assert.ok(target)
    assert.ok(existsSync(fileURLToPath(new URL(target, packageRoot))), `${target} exists`)
  }
})

test("the server entry keeps its id and has no server behavior", async () => {
  const plugin = (await import("../../index.ts")).default
  assert.equal(plugin.id, SERVER_PLUGIN_ID)
  await plugin.setup({} as never)
})

type DistPlugin = { readonly default: { readonly id: string; readonly setup: (context: never) => unknown } }

/** Generated dist modules carry no type declarations on purpose. */
async function importDist(name: string): Promise<DistPlugin> {
  return (await import(new URL(`../../dist/${name}`, import.meta.url).href)) as DistPlugin
}

test("the compiled entries load without a transform and register the open command", async () => {
  const server = (await importDist("index.js")).default
  assert.equal(server.id, SERVER_PLUGIN_ID)
  const tui = (await importDist("tui.js")).default
  assert.equal(tui.id, TUI_PLUGIN_ID)
  const fake = fakeHost()
  tui.setup(fake.host as never)
  assert.equal(fake.layers[0]?.commands?.[0]?.id, "local.recent-folders.open")
})

test("the tui entry keeps its id and registers the open command", async () => {
  const plugin = (await import("../../tui.tsx")).default
  assert.equal(plugin.id, TUI_PLUGIN_ID)
  const fake = fakeHost()
  plugin.setup(fake.host as never)
  assert.equal(fake.layers.length, 1)
  assert.equal(fake.layers[0]?.commands?.[0]?.id, "local.recent-folders.open")
})

test("the compiled entries do not depend on the checkout directory name", () => {
  // Bun names an anonymous default export after the directory it builds in;
  // that made dist/ differ between clones and worktrees.
  for (const name of ["index.js", "tui.js"]) {
    const source = readFileSync(new URL(`dist/${name}`, packageRoot), "utf8")
    assert.doesNotMatch(source, /\b\w+_default\b/, `${name} has no directory-derived identifier`)
  }
})
