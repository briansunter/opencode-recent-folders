// Produces the files OpenCode loads from installed copies.
//
// The host applies its Solid JSX transform only to plugin sources outside
// node_modules, and an installed package lives inside node_modules. The
// TUI entry is therefore compiled here with the same babel-preset-solid
// transform the host uses (via @opentui/solid's Bun plugin), and both entries
// are bundled with the host-provided packages left external. The result is
// plain JS that loads without any transform.
//
// Do not name a package.json script "build", "prepare", "install",
// "postinstall", or "prepack": pacote runs `npm install` inside the clone for
// any of those when the package is installed as a git dependency, and
// OpenCode 2.3.x's bundled npm fails that child process. dist/ is committed
// instead, so an install needs no build step.
import { rm } from "node:fs/promises"
import { createSolidTransformPlugin } from "@opentui/solid/bun-plugin"

const outdir = "dist"
await rm(outdir, { recursive: true, force: true })
const result = await Bun.build({
  entrypoints: ["index.ts", "tui.tsx"],
  outdir,
  target: "bun",
  format: "esm",
  splitting: false,
  sourcemap: "none",
  plugins: [createSolidTransformPlugin()],
  // Resolved by the host at load time (runtime modules), never bundled.
  external: ["solid-js", "solid-js/*", "@opentui/*", "@opencode/*"],
})
if (!result.success) {
  for (const log of result.logs) console.error(log)
  process.exit(1)
}
for (const output of result.outputs) console.log(`built ${output.path}`)
