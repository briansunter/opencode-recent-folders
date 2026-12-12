import assert from "node:assert/strict"
import test from "node:test"
import { PICKER_COMMAND, PICKER_COMMAND_PREFIX } from "../../src/ids.ts"
import { FOOTER_ACTIONS, folderPickerCommands } from "../../src/picker/commands.ts"
import type { FolderPickerController } from "../../src/picker/controller.ts"

function fakeController() {
  const calls: string[] = []
  const controller: FolderPickerController = {
    query: () => "",
    setQuery: value => void calls.push(`query:${value}`),
    titleLine: () => "",
    notice: () => "",
    entries: () => [],
    rows: () => [],
    highlightedId: () => undefined,
    highlightedRow: () => undefined,
    move: delta => void calls.push(`move:${delta}`),
    moveFirst: () => void calls.push("first"),
    moveLast: () => void calls.push("last"),
    activate: () => void calls.push("activate"),
    activateAt: directory => void calls.push(`activateAt:${directory}`),
    toggleFavorite: () => void calls.push("favorite"),
    takeRequest: () => new Promise(() => {}),
    resetRequests: () => {},
    dispose: () => {},
  }
  return { controller, calls }
}

test("every picker command has a unique, stable, prefixed id", () => {
  const { controller } = fakeController()
  const commands = folderPickerCommands(controller)
  const ids = commands.map(command => command.id)
  assert.equal(new Set(ids).size, ids.length, "ids are unique")
  assert.ok(
    ids.every(id => id.startsWith(`${PICKER_COMMAND_PREFIX}.`)),
    "ids share the picker prefix",
  )
  assert.deepEqual(ids.slice().sort(), Object.values(PICKER_COMMAND).slice().sort())
})

test("commands drive the controller", () => {
  const { controller, calls } = fakeController()
  const byBind = new Map(folderPickerCommands(controller).map(command => [command.bind, command] as const))
  const expected: Record<string, string> = {
    up: "move:-1",
    down: "move:1",
    pageup: "move:-10",
    pagedown: "move:10",
    home: "first",
    end: "last",
    enter: "activate",
    "ctrl+f": "favorite",
  }
  for (const [bind, call] of Object.entries(expected)) {
    const command = byBind.get(bind)
    assert.ok(command, `${bind} is bound`)
    command.run()
    assert.equal(calls.at(-1), call, `${bind} runs ${call}`)
  }
})

test("escape reports not-handled so the host closes the picker", () => {
  const { controller } = fakeController()
  const closeCommand = folderPickerCommands(controller).find(command => command.bind === "escape")
  assert.ok(closeCommand)
  assert.equal(closeCommand.run(), false)
})

test("footer actions reference real commands with matching default bindings", () => {
  const { controller } = fakeController()
  const commands = folderPickerCommands(controller)
  for (const action of FOOTER_ACTIONS) {
    const command = commands.find(entry => entry.id === action.id)
    assert.ok(command, `${action.id} is a real command`)
    assert.equal(command.bind, action.bind)
  }
})

test("every command carries a title and the picker command group", () => {
  const { controller } = fakeController()
  for (const command of folderPickerCommands(controller)) {
    assert.ok(command.title.trim(), `${command.id} has a title`)
    assert.equal(command.group, "Recent Folders")
  }
})
