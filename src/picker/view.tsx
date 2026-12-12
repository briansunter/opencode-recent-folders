// Folder picker built on the documented custom-JSX dialog API
// (`context.ui.dialog.show`, OpenCode 2.0 docs → Build plugins → CLI).
//
// Keyboard scope: the host pushes its exclusive "modal" keymap mode while any
// dialog is shown, and the view registers its bindings in a `mode: "modal"`
// layer created inside the dialog component. The layer is disposed when the
// dialog JSX unmounts, so bindings never leak to the background. Escape
// returns false ("not handled"), letting the host's own dialog layer close
// the picker.

import type { KeymapLayer } from "@opencode/plugin/tui/context"
import {
  CliRenderEvents,
  type InputRenderable,
  MouseButton,
  type MouseEvent,
  type ScrollBoxRenderable,
  TextAttributes,
} from "@opentui/core"
import type { JSX } from "@opentui/solid"
import { useRenderer, useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, For, Show, untrack } from "solid-js"
import { type FolderRow, singleLine } from "../core/index.ts"
import { FOOTER_ACTIONS, folderPickerCommands } from "./commands.ts"
import type { FolderPickerController } from "./controller.ts"
import { folderPalette } from "./palette.ts"

export function FolderPickerDialog(props: {
  readonly controller: FolderPickerController
  /** Scoped keymap registration: the plugin's context.keymap.layer. */
  readonly layer: (factory: () => KeymapLayer) => void
  readonly shortcut?: (id: string) => readonly string[] | undefined
  readonly themeMode?: string
  /** The host's resolved theme (context.theme); missing tokens fall back. */
  readonly theme?: unknown
}): JSX.Element {
  const c = props.controller
  const colors = folderPalette(props.theme, props.themeMode)
  const renderer = useRenderer()
  const dimensions = useTerminalDimensions()

  // Bindings live only while this dialog component is mounted: the plugin
  // keymap layer API disposes the layer with the owning reactive scope.
  props.layer(() => ({
    mode: "modal",
    commands: folderPickerCommands(c) as KeymapLayer["commands"],
  }))

  // Focus the search input after mount, once layout settles — the same
  // pattern the host's own dialogs use. The value restores the persisted
  // query when the dialog is re-shown (read untracked so typing never
  // rewrites the buffer or moves the cursor).
  let inputRef: InputRenderable | undefined
  const attachInput = (node: InputRenderable) => {
    inputRef = node
    setTimeout(() => {
      if (inputRef === node && !node.isDestroyed) node.focus()
    }, 1)
  }

  let scroll: ScrollBoxRenderable | undefined
  let scrollScheduled = false
  // Rows are two lines tall (path + metadata), so the whole row has to fit,
  // not just its first line. Scrolling up also brings the section header
  // directly above the row back into view, so the first row of a section
  // never shows without its label.
  function followHighlight() {
    if (!scroll || scroll.isDestroyed) return
    const entries = c.entries()
    const position = entries.findIndex(entry => entry.kind === "row" && entry.id === c.highlightedId())
    if (position < 0) return
    const children = scroll.getChildren()
    const target = children[position]
    if (!target) return
    const header = entries[position - 1]?.kind === "header" ? children[position - 1] : undefined
    const top = (header ?? target).y - scroll.y
    const bottom = target.y + target.height - scroll.y
    // The row itself wins over its header when both do not fit (a 3-line
    // viewport in a very short terminal).
    if (bottom > scroll.height) scroll.scrollBy(bottom - scroll.height)
    else if (top < 0) scroll.scrollBy(Math.max(top, bottom - scroll.height))
  }
  function scheduleScroll() {
    if (scrollScheduled) return
    scrollScheduled = true
    renderer.once(CliRenderEvents.FRAME, () => {
      scrollScheduled = false
      followHighlight()
    })
    renderer.requestRender()
  }
  createEffect(() => {
    c.highlightedId()
    c.entries()
    scheduleScroll()
  })

  // A row switches on a plain left click only: the left button must go down
  // and come back up on the same row with no drag in between. Right and
  // middle clicks, and drags released over a row (from another row, the
  // title, or a text selection), never switch folders. OpenTUI flags even a
  // plain click's release as isDragging (the press captures the pointer), so
  // drags are detected from onMouseDrag instead.
  let pressedDirectory: string | undefined
  const onRowMouseDown = (directory: string, event: MouseEvent) => {
    pressedDirectory = event.button === MouseButton.LEFT ? directory : undefined
  }
  // Any release or drag anywhere in the dialog disarms the press: a press on a
  // row's selectable text starts a text selection without pointer capture, so
  // its release can land off the rows, where no row handler would see it.
  // (Row handlers run first; the dialog's run as the events bubble up.)
  const disarmPress = () => {
    pressedDirectory = undefined
  }
  const onRowMouseUp = (directory: string, event: MouseEvent) => {
    const pressed = pressedDirectory
    pressedDirectory = undefined
    if (event.button !== MouseButton.LEFT || event.modifiers?.ctrl || pressed !== directory) return
    c.activateAt(directory)
  }

  const listHeight = createMemo(() => {
    const lines = c.entries().length * 2 + 1
    return Math.max(3, Math.min(lines, Math.floor(dimensions().height / 2) - 4))
  })

  const keyFor = (action: { readonly id: string; readonly bind: string }) =>
    props.shortcut?.(action.id)?.[0] ?? action.bind

  const metaFor = (row: FolderRow) => {
    const parts = []
    if (row.sessionCount > 0) parts.push(`${row.sessionCount} session${row.sessionCount === 1 ? "" : "s"}`)
    if (row.lastTitle) parts.push(`last: ${singleLine(row.lastTitle, 56)}`)
    if (!parts.length) parts.push("no sessions yet")
    if (row.projectName) parts.push(singleLine(row.projectName, 40))
    return parts.join(" · ")
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: TUI box, not a DOM element; it only disarms row clicks
    <box
      flexDirection="column"
      gap={1}
      paddingBottom={1}
      paddingLeft={3}
      paddingRight={3}
      onMouseUp={disarmPress}
      onMouseDrag={disarmPress}
    >
      <text attributes={TextAttributes.BOLD} fg={colors.base}>
        {c.titleLine()}
      </text>
      <Show when={c.notice()}>
        <text fg={colors.muted}>{c.notice()}</text>
      </Show>
      <input
        ref={attachInput}
        value={untrack(c.query)}
        onInput={value => c.setQuery(value)}
        placeholder="Search folders by path, title, or project…"
        placeholderColor={colors.muted}
      />
      <box flexGrow={1} flexShrink={1} paddingLeft={1} paddingRight={1}>
        <Show
          when={c.rows().length > 0}
          fallback={
            <text fg={colors.muted}>{c.query() ? `No folders match "${c.query()}".` : "No folders available."}</text>
          }
        >
          <scrollbox
            ref={(node: ScrollBoxRenderable) => {
              scroll = node
            }}
            maxHeight={listHeight()}
            paddingLeft={1}
            paddingRight={1}
          >
            <For each={c.entries()}>
              {entry =>
                entry.kind === "header" ? (
                  <box paddingTop={1}>
                    <text attributes={TextAttributes.BOLD} fg={colors.accent} wrapMode="none">
                      {`${entry.label} (${entry.count})`}
                    </text>
                  </box>
                ) : (
                  // biome-ignore lint/a11y/noStaticElementInteractions: a TUI row is not a DOM element; clicking it is the interaction
                  <box
                    flexDirection="column"
                    onMouseDown={(event: MouseEvent) => onRowMouseDown(entry.directory, event)}
                    onMouseDrag={() => {
                      pressedDirectory = undefined
                    }}
                    onMouseUp={(event: MouseEvent) => onRowMouseUp(entry.directory, event)}
                  >
                    <box flexDirection="row" gap={1}>
                      <text flexShrink={0} fg={entry.id === c.highlightedId() ? colors.accent : undefined}>
                        {entry.id === c.highlightedId() ? "›" : " "}
                      </text>
                      <text flexShrink={0} fg={entry.current ? colors.check : undefined}>
                        {entry.current ? "●" : " "}
                      </text>
                      <text
                        flexGrow={1}
                        overflow="hidden"
                        wrapMode="none"
                        fg={entry.id === c.highlightedId() ? colors.accent : colors.base}
                        attributes={entry.id === c.highlightedId() ? TextAttributes.BOLD : undefined}
                      >
                        {entry.display}
                      </text>
                      <text flexShrink={0} fg={colors.muted} wrapMode="none">
                        {entry.updated}
                      </text>
                    </box>
                    <box paddingLeft={2}>
                      <text fg={colors.muted} overflow="hidden" wrapMode="none">
                        {metaFor(entry)}
                      </text>
                    </box>
                  </box>
                )
              }
            </For>
          </scrollbox>
        </Show>
      </box>
      <box flexDirection="row" flexWrap="wrap" columnGap={2} rowGap={1} flexShrink={0}>
        <For each={FOOTER_ACTIONS}>
          {action => (
            <text fg={colors.base} wrapMode="none" flexShrink={0}>
              {action.title} <span style={{ fg: colors.muted }}>{keyFor(action)}</span>
            </text>
          )}
        </For>
      </box>
    </box>
  )
}
