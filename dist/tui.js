// @bun
// tui.tsx
import { Plugin } from "@opencode/plugin/tui";

// src/core/discovery.ts
var DISCOVER_PAGE_SIZE = 100;
var DISCOVER_MAX_PAGES = 10;
async function discoverSessions({
  list,
  pageSize = DISCOVER_PAGE_SIZE,
  maxPages = DISCOVER_MAX_PAGES,
  signal
}) {
  if (typeof list !== "function")
    throw new Error("A client session list function is required for discovery.");
  if (!Number.isInteger(pageSize) || pageSize < 1 || !Number.isInteger(maxPages) || maxPages < 1) {
    throw new Error("Discovery pageSize and maxPages must be positive integers.");
  }
  const sessions = [];
  const seen = new Set;
  let cursor;
  let more = false;
  let pages = 0;
  while (pages < maxPages) {
    const input = { limit: pageSize, order: "desc" };
    if (cursor !== undefined)
      input.cursor = cursor;
    signal?.throwIfAborted();
    const page = await untilAborted(list(input, { signal }), signal);
    pages += 1;
    const data = Array.isArray(page?.data) ? page.data : [];
    for (const session of data) {
      if (!session || typeof session !== "object")
        continue;
      const id = session.id;
      if (typeof id !== "string" || seen.has(id))
        continue;
      seen.add(id);
      sessions.push(session);
    }
    const next = typeof page?.cursor?.next === "string" && page.cursor.next ? page.cursor.next : undefined;
    if (next === undefined || data.length === 0) {
      more = false;
      break;
    }
    cursor = next;
    more = true;
  }
  return { sessions, pages, truncated: more };
}
function untilAborted(promise, signal) {
  const settled = Promise.resolve(promise);
  if (!signal)
    return settled;
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      settled.catch(() => {});
      reject(signal.reason);
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    settled.then((value) => {
      signal.removeEventListener("abort", onAbort);
      resolve(value);
    }, (error) => {
      signal.removeEventListener("abort", onAbort);
      reject(error);
    });
  });
}
// src/core/errors.ts
function stringField(value, key) {
  const field = value[key];
  return typeof field === "string" ? field.trim() : "";
}
function errorMessage(error) {
  if (typeof error === "string")
    return error.trim() || "Unknown error.";
  if (error !== null && typeof error === "object") {
    const message = stringField(error, "message");
    if (message)
      return message;
    for (const field of ["_tag", "type", "code"]) {
      const tag = stringField(error, field);
      if (tag)
        return `${tag} (no message).`;
    }
    return "Unknown error.";
  }
  if (error === undefined || error === null)
    return "Unknown error.";
  return String(error) || "Unknown error.";
}
// src/core/favorites.ts
function normalizeFavorites(value) {
  const list = Array.isArray(value) ? value : [];
  const seen = new Set;
  const folders = [];
  for (const entry of list) {
    if (typeof entry !== "string")
      continue;
    const directory = entry.trim();
    if (!directory || seen.has(directory))
      continue;
    seen.add(directory);
    folders.push(directory);
  }
  return folders;
}
function toggleFolderFavorite(folders, directory) {
  const current = normalizeFavorites(folders);
  if (typeof directory !== "string" || !directory.trim())
    return current;
  const clean = directory.trim();
  return current.includes(clean) ? current.filter((entry) => entry !== clean) : [...current, clean];
}
// src/core/folders.ts
function field(value, key) {
  if (typeof value !== "object" || value === null)
    return;
  return value[key];
}
function trimmed(value) {
  return typeof value === "string" ? value.trim() : "";
}
function latestTimestamp(time, keys) {
  if (typeof time !== "object" || time === null)
    return 0;
  let best = 0;
  for (const key of keys) {
    const value = time[key];
    if (typeof value === "number" && Number.isFinite(value) && value > best)
      best = value;
  }
  return best;
}
function lastActiveOf(session) {
  return latestTimestamp(field(session, "time"), ["viewed", "updated", "created"]);
}
function sessionDirectory(session) {
  return trimmed(field(field(session, "location"), "directory")) || trimmed(field(session, "directory"));
}
function projectDirectory(project) {
  const canonical = trimmed(field(project, "canonical"));
  return canonical === "/" ? "" : canonical;
}
function projectActive(project) {
  return latestTimestamp(field(project, "time"), ["active", "updated", "created"]);
}
function buildFolderIndex(sessions, projects) {
  const folders = new Map;
  const titleActivity = new Map;
  for (const session of Array.isArray(sessions) ? sessions : []) {
    const directory = sessionDirectory(session);
    if (!directory)
      continue;
    const lastActive = lastActiveOf(session);
    const lastTitle = trimmed(field(session, "title"));
    const existing = folders.get(directory);
    if (!existing) {
      folders.set(directory, {
        directory,
        lastActive,
        sessionCount: 1,
        lastTitle,
        projectName: "",
        fromProject: false
      });
      if (lastTitle)
        titleActivity.set(directory, lastActive);
      continue;
    }
    existing.sessionCount += 1;
    if (lastActive >= existing.lastActive)
      existing.lastActive = lastActive;
    const newestTitle = titleActivity.get(directory);
    if (lastTitle && (newestTitle === undefined || lastActive > newestTitle)) {
      existing.lastTitle = lastTitle;
      titleActivity.set(directory, lastActive);
    }
  }
  for (const project of Array.isArray(projects) ? projects : []) {
    const directory = projectDirectory(project);
    if (!directory)
      continue;
    const lastActive = projectActive(project);
    const name = trimmed(field(project, "name"));
    const existing = folders.get(directory);
    if (!existing) {
      folders.set(directory, {
        directory,
        lastActive,
        sessionCount: 0,
        lastTitle: "",
        projectName: name,
        fromProject: true
      });
      continue;
    }
    existing.lastActive = Math.max(existing.lastActive, lastActive);
    existing.fromProject = true;
    if (!existing.projectName)
      existing.projectName = name;
  }
  return [...folders.values()];
}
// src/core/location.ts
class FolderLocation {
  directory;
  constructor(directory) {
    this.directory = directory;
  }
}
// src/core/time.ts
var WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var weekdayOf = (date) => WEEKDAYS[date.getDay()] ?? "";
var monthOf = (date) => MONTHS[date.getMonth()] ?? "";
function formatRelativeTime(now, then) {
  if (typeof then !== "number" || !Number.isFinite(then) || then <= 0)
    return "unknown";
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 45)
    return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60)
    return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24)
    return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7)
    return `${days}d ago`;
  const date = new Date(then);
  const label = `${monthOf(date)} ${date.getDate()}`;
  return date.getFullYear() === new Date(now).getFullYear() ? label : `${label}, ${date.getFullYear()}`;
}
function startOfDay(ms) {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}
function bucketLabel(now, then) {
  if (typeof then !== "number" || !Number.isFinite(then) || then <= 0)
    return "Older";
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86400000);
  if (days <= 0)
    return "Today";
  if (days === 1)
    return "Yesterday";
  const date = new Date(then);
  const label = `${weekdayOf(date)}, ${monthOf(date)} ${date.getDate()}`;
  return date.getFullYear() === new Date(now).getFullYear() ? label : `${label}, ${date.getFullYear()}`;
}

// src/core/rows.ts
function rowFor(folder, {
  favorite,
  now,
  formatPath,
  current
}) {
  return {
    kind: "row",
    id: folder.directory,
    directory: folder.directory,
    display: formatPath(folder.directory),
    lastActive: folder.lastActive,
    updated: folder.lastActive > 0 ? formatRelativeTime(now, folder.lastActive) : "",
    sessionCount: folder.sessionCount,
    lastTitle: folder.lastTitle,
    projectName: folder.projectName,
    favorite,
    current: typeof current === "string" && current !== "" && current === folder.directory
  };
}
function buildFolderRows(index, { favorites = [], now = Date.now(), formatPath = (value) => value, current } = {}) {
  const favoriteSet = new Set(normalizeFavorites(favorites));
  const summary = Array.isArray(index) ? index : [];
  const byDirectory = new Map(summary.map((folder) => [folder.directory, folder]));
  const favoriteRows = [...favoriteSet].map((directory) => {
    const folder = byDirectory.get(directory) ?? {
      directory,
      lastActive: 0,
      sessionCount: 0,
      lastTitle: "",
      projectName: ""
    };
    return rowFor(folder, { favorite: true, now, formatPath, current });
  });
  favoriteRows.sort((left, right) => right.lastActive - left.lastActive || left.directory.localeCompare(right.directory));
  const rest = summary.filter((folder) => !favoriteSet.has(folder.directory)).sort((left, right) => right.lastActive - left.lastActive || left.directory.localeCompare(right.directory));
  const entries = [];
  if (favoriteRows.length) {
    entries.push({ kind: "header", id: "section:favorites", label: "\u2605 Favorites", count: favoriteRows.length });
    entries.push(...favoriteRows);
  }
  let label;
  let header;
  for (const folder of rest) {
    const next = bucketLabel(now, folder.lastActive);
    if (next !== label) {
      label = next;
      header = { kind: "header", id: `section:${label}`, label, count: 0 };
      entries.push(header);
    }
    if (header)
      header.count += 1;
    entries.push(rowFor(folder, { favorite: false, now, formatPath, current }));
  }
  return entries;
}
function filterFolderEntries(query, entries) {
  const terms = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const list = Array.isArray(entries) ? entries : [];
  if (!terms.length)
    return list;
  const kept = [];
  let pending;
  for (const entry of list) {
    if (entry.kind === "header") {
      pending = { ...entry, count: 0 };
      continue;
    }
    const haystack = `${entry.directory ?? ""}
${entry.display ?? ""}
${entry.lastTitle ?? ""}
${entry.projectName ?? ""}`.toLowerCase();
    if (!terms.every((term) => haystack.includes(term)))
      continue;
    if (pending) {
      kept.push(pending);
      pending = undefined;
    }
    kept.push(entry);
  }
  for (let position = 0;position < kept.length; position++) {
    const entry = kept[position];
    if (entry?.kind !== "header")
      continue;
    let count = 0;
    for (let next = position + 1;next < kept.length; next++) {
      const row = kept[next];
      if (row?.kind !== "row")
        break;
      count += 1;
    }
    kept[position] = { ...entry, count };
  }
  return kept;
}
// src/core/text.ts
function singleLine(text, limit) {
  const collapsed = String(text ?? "").replace(/\s+/g, " ").trim();
  return collapsed.length > limit ? `${collapsed.slice(0, limit - 1).trimEnd()}\u2026` : collapsed;
}
// src/ids.ts
var SERVER_PLUGIN_ID = "local.recent-folders";
var TUI_PLUGIN_ID = "local.recent-folders.tui";
var OPEN_COMMAND_ID = "local.recent-folders.open";
var PICKER_COMMAND_PREFIX = "local.recent-folders.picker";
var PICKER_COMMAND = {
  prev: `${PICKER_COMMAND_PREFIX}.prev`,
  next: `${PICKER_COMMAND_PREFIX}.next`,
  pageUp: `${PICKER_COMMAND_PREFIX}.page_up`,
  pageDown: `${PICKER_COMMAND_PREFIX}.page_down`,
  first: `${PICKER_COMMAND_PREFIX}.first`,
  last: `${PICKER_COMMAND_PREFIX}.last`,
  switch: `${PICKER_COMMAND_PREFIX}.switch`,
  favorite: `${PICKER_COMMAND_PREFIX}.favorite`,
  back: `${PICKER_COMMAND_PREFIX}.back`
};

// src/picker/controller.ts
import { createEffect, createMemo, createRoot, createSignal, untrack } from "solid-js";
function createFolderPickerController(options) {
  return createRoot((dispose) => {
    const favorites = options.favorites ?? (() => []);
    const onToggleFavorite = options.toggleFavorite;
    const formatPath = options.formatPath ?? ((value) => value);
    const current = options.current ?? (() => {
      return;
    });
    const now = options.now ?? (() => Date.now());
    const toast = options.toast ?? (() => {});
    const index = buildFolderIndex(options.sessions, options.projects);
    const [query, setQuerySignal] = createSignal("");
    const [highlight, setHighlight] = createSignal(undefined);
    const lastHighlightIndex = { value: 0 };
    const entries = createMemo(() => {
      const all = buildFolderRows(index, {
        favorites: favorites(),
        now: now(),
        formatPath,
        current: current()
      });
      return filterFolderEntries(query(), all);
    });
    const rows = createMemo(() => entries().filter((entry) => entry.kind === "row"));
    createEffect(() => {
      const list = rows();
      untrack(() => {
        const wanted = highlight();
        if (list.length === 0)
          return;
        if (wanted !== undefined && list.some((row) => row.id === wanted))
          return;
        const fallback = list[Math.min(lastHighlightIndex.value, list.length - 1)];
        if (fallback)
          setHighlight(fallback.id);
      });
    });
    createEffect(() => {
      const position = rows().findIndex((row) => row.id === highlight());
      if (position >= 0)
        lastHighlightIndex.value = position;
    });
    const highlightedRow = () => rows().find((row) => row.id === highlight());
    function moveToIndex(position) {
      const list = rows();
      if (!list.length)
        return;
      const clamped = Math.max(0, Math.min(position, list.length - 1));
      const row = list[clamped];
      if (!row)
        return;
      lastHighlightIndex.value = clamped;
      setHighlight(row.id);
    }
    function move(delta) {
      const list = rows();
      if (!list.length)
        return;
      const position = list.findIndex((row) => row.id === highlight());
      const base = position < 0 ? 0 : position + delta;
      const next = (base % list.length + list.length) % list.length;
      const row = list[next];
      if (!row)
        return;
      lastHighlightIndex.value = next;
      setHighlight(row.id);
    }
    let queued;
    let waiter;
    function request(value) {
      if (waiter) {
        const resolve = waiter;
        waiter = undefined;
        resolve(value);
        return;
      }
      queued = value;
    }
    function activate() {
      const row = highlightedRow();
      if (row)
        request({ type: "switch", directory: row.directory });
    }
    function activateAt(directory) {
      const row = rows().find((entry) => entry.id === directory);
      if (!row)
        return;
      setHighlight(row.id);
      request({ type: "switch", directory: row.directory });
    }
    function toggleFavorite() {
      const row = highlightedRow();
      if (!row || typeof onToggleFavorite !== "function")
        return;
      Promise.resolve().then(() => onToggleFavorite(row.directory)).catch((error) => {
        toast({ message: `Could not update favorites: ${errorMessage(error)}`, variant: "error" });
      });
    }
    function titleLine() {
      const list = rows();
      const count = list.length;
      const favoritesCount = list.filter((row) => row.favorite).length;
      return `Recent folders \u2014 ${count} folder${count === 1 ? "" : "s"}${favoritesCount ? ` \xB7 ${favoritesCount} favorite${favoritesCount === 1 ? "" : "s"}` : ""}`;
    }
    const truncatedAt = options.truncatedAt;
    const notice = () => typeof truncatedAt === "number" && truncatedAt > 0 ? `Only the newest ${truncatedAt} ${truncatedAt === 1 ? "session was" : "sessions were"} scanned; older folders may be missing.` : "";
    return {
      query: () => query(),
      setQuery: (value) => setQuerySignal(String(value ?? "")),
      titleLine,
      notice,
      entries,
      rows,
      highlightedId: () => highlight(),
      highlightedRow,
      move,
      moveFirst: () => moveToIndex(0),
      moveLast: () => moveToIndex(rows().length - 1),
      activate,
      activateAt,
      toggleFavorite,
      takeRequest() {
        if (queued !== undefined) {
          const value = queued;
          queued = undefined;
          return Promise.resolve(value);
        }
        return new Promise((resolve) => {
          waiter = resolve;
        });
      },
      resetRequests() {
        queued = undefined;
        waiter = undefined;
      },
      dispose
    };
  });
}

// src/picker/view.tsx
import { createTextNode as _$createTextNode } from "@opentui/solid";
import { memo as _$memo } from "@opentui/solid";
import { insertNode as _$insertNode } from "@opentui/solid";
import { use as _$use } from "@opentui/solid";
import { createComponent as _$createComponent } from "@opentui/solid";
import { effect as _$effect } from "@opentui/solid";
import { insert as _$insert } from "@opentui/solid";
import { setProp as _$setProp } from "@opentui/solid";
import { createElement as _$createElement } from "@opentui/solid";
import { CliRenderEvents, MouseButton, TextAttributes } from "@opentui/core";
import { useRenderer, useTerminalDimensions } from "@opentui/solid";
import { createEffect as createEffect2, createMemo as createMemo2, For, Show, untrack as untrack2 } from "solid-js";

// src/picker/commands.ts
function folderPickerCommands(c) {
  return [
    { id: PICKER_COMMAND.prev, title: "Previous folder", group: "Recent Folders", bind: "up", run: () => c.move(-1) },
    { id: PICKER_COMMAND.next, title: "Next folder", group: "Recent Folders", bind: "down", run: () => c.move(1) },
    { id: PICKER_COMMAND.pageUp, title: "Page up", group: "Recent Folders", bind: "pageup", run: () => c.move(-10) },
    {
      id: PICKER_COMMAND.pageDown,
      title: "Page down",
      group: "Recent Folders",
      bind: "pagedown",
      run: () => c.move(10)
    },
    {
      id: PICKER_COMMAND.first,
      title: "First folder",
      group: "Recent Folders",
      bind: "home",
      run: () => c.moveFirst()
    },
    { id: PICKER_COMMAND.last, title: "Last folder", group: "Recent Folders", bind: "end", run: () => c.moveLast() },
    {
      id: PICKER_COMMAND.switch,
      title: "Switch folder",
      group: "Recent Folders",
      bind: "enter",
      run: () => c.activate()
    },
    {
      id: PICKER_COMMAND.favorite,
      title: "Toggle favorite",
      group: "Recent Folders",
      bind: "ctrl+f",
      run: () => c.toggleFavorite()
    },
    { id: PICKER_COMMAND.back, title: "Close", group: "Recent Folders", bind: "escape", run: () => false }
  ];
}
var FOOTER_ACTIONS = [
  { id: PICKER_COMMAND.switch, bind: "enter", title: "switch" },
  { id: PICKER_COMMAND.favorite, bind: "ctrl+f", title: "favorite" },
  { id: PICKER_COMMAND.back, bind: "escape", title: "close" }
];

// src/picker/palette.ts
import { RGBA, rgbToHex } from "@opentui/core";
var DARK = { base: "#e6edf3", muted: "#8b949e", accent: "#58a6ff", check: "#3fb950" };
var LIGHT = { base: "#1f2328", muted: "#59636e", accent: "#0969da", check: "#1a7f37" };
function fallbackPalette(themeMode) {
  return themeMode === "light" ? LIGHT : DARK;
}
function isRgbaLike(value) {
  return value instanceof RGBA || typeof value === "object" && value !== null && typeof value.toInts === "function";
}
var HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
function asColor(value) {
  if (typeof value === "string") {
    const text = value.trim();
    return HEX.test(text) ? text : "";
  }
  if (!isRgbaLike(value))
    return "";
  const intent = value.intent;
  if (intent !== undefined && intent !== "rgb")
    return "";
  try {
    const hex = rgbToHex(value);
    return HEX.test(hex) ? hex : "";
  } catch {
    return "";
  }
}
function at(value, path) {
  let current = value;
  for (const key of path) {
    if (typeof current !== "object" || current === null)
      return;
    current = current[key];
  }
  return current;
}
function pick(theme, paths, fallback) {
  for (const path of paths) {
    const color = asColor(at(theme, path));
    if (color)
      return color;
  }
  return fallback;
}
function folderPalette(theme, themeMode) {
  const fallback = fallbackPalette(themeMode);
  return {
    base: pick(theme, [["text", "base"]], fallback.base),
    muted: pick(theme, [["text", "muted"]], fallback.muted),
    accent: pick(theme, [
      ["markdown", "link"],
      ["accent", "base"]
    ], fallback.accent),
    check: pick(theme, [["text", "feedback", "success", "base"]], fallback.check)
  };
}

// src/picker/view.tsx
function FolderPickerDialog(props) {
  const c = props.controller;
  const colors = folderPalette(props.theme, props.themeMode);
  const renderer = useRenderer();
  const dimensions = useTerminalDimensions();
  props.layer(() => ({
    mode: "modal",
    commands: folderPickerCommands(c)
  }));
  let inputRef;
  const attachInput = (node) => {
    inputRef = node;
    setTimeout(() => {
      if (inputRef === node && !node.isDestroyed)
        node.focus();
    }, 1);
  };
  let scroll;
  let scrollScheduled = false;
  function followHighlight() {
    if (!scroll || scroll.isDestroyed)
      return;
    const entries = c.entries();
    const position = entries.findIndex((entry) => entry.kind === "row" && entry.id === c.highlightedId());
    if (position < 0)
      return;
    const children = scroll.getChildren();
    const target = children[position];
    if (!target)
      return;
    const header = entries[position - 1]?.kind === "header" ? children[position - 1] : undefined;
    const top = (header ?? target).y - scroll.y;
    const bottom = target.y + target.height - scroll.y;
    if (bottom > scroll.height)
      scroll.scrollBy(bottom - scroll.height);
    else if (top < 0)
      scroll.scrollBy(Math.max(top, bottom - scroll.height));
  }
  function scheduleScroll() {
    if (scrollScheduled)
      return;
    scrollScheduled = true;
    renderer.once(CliRenderEvents.FRAME, () => {
      scrollScheduled = false;
      followHighlight();
    });
    renderer.requestRender();
  }
  createEffect2(() => {
    c.highlightedId();
    c.entries();
    scheduleScroll();
  });
  let pressedDirectory;
  const onRowMouseDown = (directory, event) => {
    pressedDirectory = event.button === MouseButton.LEFT ? directory : undefined;
  };
  const disarmPress = () => {
    pressedDirectory = undefined;
  };
  const onRowMouseUp = (directory, event) => {
    const pressed = pressedDirectory;
    pressedDirectory = undefined;
    if (event.button !== MouseButton.LEFT || event.modifiers?.ctrl || pressed !== directory)
      return;
    c.activateAt(directory);
  };
  const listHeight = createMemo2(() => {
    const lines = c.entries().length * 2 + 1;
    return Math.max(3, Math.min(lines, Math.floor(dimensions().height / 2) - 4));
  });
  const keyFor = (action) => props.shortcut?.(action.id)?.[0] ?? action.bind;
  const metaFor = (row) => {
    const parts = [];
    if (row.sessionCount > 0)
      parts.push(`${row.sessionCount} session${row.sessionCount === 1 ? "" : "s"}`);
    if (row.lastTitle)
      parts.push(`last: ${singleLine(row.lastTitle, 56)}`);
    if (!parts.length)
      parts.push("no sessions yet");
    if (row.projectName)
      parts.push(singleLine(row.projectName, 40));
    return parts.join(" \xB7 ");
  };
  return (() => {
    var _el$ = _$createElement("box"), _el$2 = _$createElement("text"), _el$4 = _$createElement("input"), _el$5 = _$createElement("box"), _el$7 = _$createElement("box");
    _$insertNode(_el$, _el$2);
    _$insertNode(_el$, _el$4);
    _$insertNode(_el$, _el$5);
    _$insertNode(_el$, _el$7);
    _$setProp(_el$, "flexDirection", "column");
    _$setProp(_el$, "gap", 1);
    _$setProp(_el$, "paddingBottom", 1);
    _$setProp(_el$, "paddingLeft", 3);
    _$setProp(_el$, "paddingRight", 3);
    _$setProp(_el$, "onMouseUp", disarmPress);
    _$setProp(_el$, "onMouseDrag", disarmPress);
    _$insert(_el$2, () => c.titleLine());
    _$insert(_el$, _$createComponent(Show, {
      get when() {
        return c.notice();
      },
      get children() {
        var _el$3 = _$createElement("text");
        _$insert(_el$3, () => c.notice());
        _$effect((_$p) => _$setProp(_el$3, "fg", colors.muted, _$p));
        return _el$3;
      }
    }), _el$4);
    _$use(attachInput, _el$4);
    _$setProp(_el$4, "onInput", (value) => c.setQuery(value));
    _$setProp(_el$4, "placeholder", "Search folders by path, title, or project\u2026");
    _$setProp(_el$5, "flexGrow", 1);
    _$setProp(_el$5, "flexShrink", 1);
    _$setProp(_el$5, "paddingLeft", 1);
    _$setProp(_el$5, "paddingRight", 1);
    _$insert(_el$5, _$createComponent(Show, {
      get when() {
        return c.rows().length > 0;
      },
      get fallback() {
        return (() => {
          var _el$8 = _$createElement("text");
          _$insert(_el$8, (() => {
            var _c$ = _$memo(() => !!c.query());
            return () => _c$() ? `No folders match "${c.query()}".` : "No folders available.";
          })());
          _$effect((_$p) => _$setProp(_el$8, "fg", colors.muted, _$p));
          return _el$8;
        })();
      },
      get children() {
        var _el$6 = _$createElement("scrollbox");
        _$use((node) => {
          scroll = node;
        }, _el$6);
        _$setProp(_el$6, "paddingLeft", 1);
        _$setProp(_el$6, "paddingRight", 1);
        _$insert(_el$6, _$createComponent(For, {
          get each() {
            return c.entries();
          },
          children: (entry) => entry.kind === "header" ? (() => {
            var _el$9 = _$createElement("box"), _el$0 = _$createElement("text");
            _$insertNode(_el$9, _el$0);
            _$setProp(_el$9, "paddingTop", 1);
            _$setProp(_el$0, "wrapMode", "none");
            _$insert(_el$0, () => `${entry.label} (${entry.count})`);
            _$effect((_p$) => {
              var _v$5 = TextAttributes.BOLD, _v$6 = colors.accent;
              _v$5 !== _p$.e && (_p$.e = _$setProp(_el$0, "attributes", _v$5, _p$.e));
              _v$6 !== _p$.t && (_p$.t = _$setProp(_el$0, "fg", _v$6, _p$.t));
              return _p$;
            }, {
              e: undefined,
              t: undefined
            });
            return _el$9;
          })() : (() => {
            var _el$1 = _$createElement("box"), _el$10 = _$createElement("box"), _el$11 = _$createElement("text"), _el$12 = _$createElement("text"), _el$13 = _$createElement("text"), _el$14 = _$createElement("text"), _el$15 = _$createElement("box"), _el$16 = _$createElement("text");
            _$insertNode(_el$1, _el$10);
            _$insertNode(_el$1, _el$15);
            _$setProp(_el$1, "flexDirection", "column");
            _$setProp(_el$1, "onMouseDown", (event) => onRowMouseDown(entry.directory, event));
            _$setProp(_el$1, "onMouseDrag", () => {
              pressedDirectory = undefined;
            });
            _$setProp(_el$1, "onMouseUp", (event) => onRowMouseUp(entry.directory, event));
            _$insertNode(_el$10, _el$11);
            _$insertNode(_el$10, _el$12);
            _$insertNode(_el$10, _el$13);
            _$insertNode(_el$10, _el$14);
            _$setProp(_el$10, "flexDirection", "row");
            _$setProp(_el$10, "gap", 1);
            _$setProp(_el$11, "flexShrink", 0);
            _$insert(_el$11, () => entry.id === c.highlightedId() ? "\u203A" : " ");
            _$setProp(_el$12, "flexShrink", 0);
            _$insert(_el$12, () => entry.current ? "\u25CF" : " ");
            _$setProp(_el$13, "flexGrow", 1);
            _$setProp(_el$13, "overflow", "hidden");
            _$setProp(_el$13, "wrapMode", "none");
            _$insert(_el$13, () => entry.display);
            _$setProp(_el$14, "flexShrink", 0);
            _$setProp(_el$14, "wrapMode", "none");
            _$insert(_el$14, () => entry.updated);
            _$insertNode(_el$15, _el$16);
            _$setProp(_el$15, "paddingLeft", 2);
            _$setProp(_el$16, "overflow", "hidden");
            _$setProp(_el$16, "wrapMode", "none");
            _$insert(_el$16, () => metaFor(entry));
            _$effect((_p$) => {
              var _v$7 = entry.id === c.highlightedId() ? colors.accent : undefined, _v$8 = entry.current ? colors.check : undefined, _v$9 = entry.id === c.highlightedId() ? colors.accent : colors.base, _v$0 = entry.id === c.highlightedId() ? TextAttributes.BOLD : undefined, { muted: _v$1, muted: _v$10 } = colors;
              _v$7 !== _p$.e && (_p$.e = _$setProp(_el$11, "fg", _v$7, _p$.e));
              _v$8 !== _p$.t && (_p$.t = _$setProp(_el$12, "fg", _v$8, _p$.t));
              _v$9 !== _p$.a && (_p$.a = _$setProp(_el$13, "fg", _v$9, _p$.a));
              _v$0 !== _p$.o && (_p$.o = _$setProp(_el$13, "attributes", _v$0, _p$.o));
              _v$1 !== _p$.i && (_p$.i = _$setProp(_el$14, "fg", _v$1, _p$.i));
              _v$10 !== _p$.n && (_p$.n = _$setProp(_el$16, "fg", _v$10, _p$.n));
              return _p$;
            }, {
              e: undefined,
              t: undefined,
              a: undefined,
              o: undefined,
              i: undefined,
              n: undefined
            });
            return _el$1;
          })()
        }));
        _$effect((_$p) => _$setProp(_el$6, "maxHeight", listHeight(), _$p));
        return _el$6;
      }
    }));
    _$setProp(_el$7, "flexDirection", "row");
    _$setProp(_el$7, "flexWrap", "wrap");
    _$setProp(_el$7, "columnGap", 2);
    _$setProp(_el$7, "rowGap", 1);
    _$setProp(_el$7, "flexShrink", 0);
    _$insert(_el$7, _$createComponent(For, {
      each: FOOTER_ACTIONS,
      children: (action) => (() => {
        var _el$17 = _$createElement("text"), _el$18 = _$createTextNode(` `), _el$19 = _$createElement("span");
        _$insertNode(_el$17, _el$18);
        _$insertNode(_el$17, _el$19);
        _$setProp(_el$17, "wrapMode", "none");
        _$setProp(_el$17, "flexShrink", 0);
        _$insert(_el$17, () => action.title, _el$18);
        _$insert(_el$19, () => keyFor(action));
        _$effect((_p$) => {
          var _v$11 = colors.base, _v$12 = {
            fg: colors.muted
          };
          _v$11 !== _p$.e && (_p$.e = _$setProp(_el$17, "fg", _v$11, _p$.e));
          _v$12 !== _p$.t && (_p$.t = _$setProp(_el$19, "style", _v$12, _p$.t));
          return _p$;
        }, {
          e: undefined,
          t: undefined
        });
        return _el$17;
      })()
    }));
    _$effect((_p$) => {
      var _v$ = TextAttributes.BOLD, _v$2 = colors.base, _v$3 = untrack2(c.query), _v$4 = colors.muted;
      _v$ !== _p$.e && (_p$.e = _$setProp(_el$2, "attributes", _v$, _p$.e));
      _v$2 !== _p$.t && (_p$.t = _$setProp(_el$2, "fg", _v$2, _p$.t));
      _v$3 !== _p$.a && (_p$.a = _$setProp(_el$4, "value", _v$3, _p$.a));
      _v$4 !== _p$.o && (_p$.o = _$setProp(_el$4, "placeholderColor", _v$4, _p$.o));
      return _p$;
    }, {
      e: undefined,
      t: undefined,
      a: undefined,
      o: undefined
    });
    return _el$;
  })();
}

// src/picker/flow.ts
async function runFolderPicker(deps) {
  const { dialog, layer } = deps;
  const toast = deps.toast;
  let loaded;
  try {
    loaded = await deps.loadFolders();
  } catch (error) {
    const message = errorMessage(error);
    toast({ message: `Could not load recent folders from the server: ${message}`, variant: "error" });
    return { status: "error", message };
  }
  const sessions = Array.isArray(loaded?.sessions) ? loaded.sessions : [];
  const projects = Array.isArray(loaded?.projects) ? loaded.projects : [];
  const favorites = normalizeFavorites(deps.favorites?.());
  if (!favorites.length && buildFolderIndex(sessions, projects).length === 0) {
    await dialog.alert({
      title: "Recent folders",
      message: "No recently opened folders were found on the connected server. Open a folder or start a session first."
    });
    return { status: "cancelled" };
  }
  const controller = createFolderPickerController({
    sessions,
    projects,
    favorites: deps.favorites ?? (() => []),
    toggleFavorite: deps.toggleFavorite,
    truncatedAt: loaded?.truncated === true ? sessions.length : undefined,
    current: deps.current,
    formatPath: deps.formatPath,
    now: deps.now,
    toast
  });
  deps.onController?.(controller);
  try {
    let settleClosed;
    let settled = false;
    const closed = new Promise((resolve) => {
      settleClosed = (value) => {
        if (settled)
          return;
        settled = true;
        resolve(value);
      };
    });
    controller.resetRequests();
    await dialog.show(() => FolderPickerDialog({
      controller,
      layer,
      shortcut: deps.shortcut,
      themeMode: deps.themeMode,
      theme: deps.theme?.()
    }), () => settleClosed?.({ type: "closed" }));
    dialog.set?.({ size: "large" });
    const outcome = await Promise.race([closed, controller.takeRequest()]);
    if (outcome.type === "closed")
      return { status: "cancelled" };
    dialog.clear();
    try {
      await deps.switchFolder(outcome.directory);
    } catch (error) {
      const message = errorMessage(error);
      toast({ message: `Could not switch folders: ${message}`, variant: "error" });
      return { status: "error", directory: outcome.directory, message };
    }
    toast({
      message: `Switched to ${deps.formatPath?.(outcome.directory) ?? outcome.directory}.`,
      variant: "success"
    });
    return { status: "switched", directory: outcome.directory };
  } finally {
    controller.dispose();
  }
}

// src/host/dialog.ts
var tick = () => new Promise((resolve) => setTimeout(resolve, 0));
function deferredDialog(host) {
  return {
    async show(render, onClose) {
      await tick();
      host.show(render, onClose);
    },
    set(options) {
      host.set(options);
    },
    clear() {
      host.clear();
    },
    async alert(options) {
      await tick();
      return host.alert(options);
    }
  };
}

// src/host/exclusive.ts
function createFlowGate(onError) {
  let busy = false;
  return (flow) => () => {
    if (busy)
      return;
    busy = true;
    Promise.resolve().then(flow).catch(onError).finally(() => {
      busy = false;
    });
  };
}

// src/host/favorites.ts
var FAVORITES_KEY = "favorites";
function createFavoritesStore(storage) {
  const [favorites, setFavorites] = storage.store(FAVORITES_KEY, {
    initial: { folders: [] }
  });
  return {
    favorites: () => favorites?.folders ?? [],
    toggleFavorite: async (directory) => {
      await setFavorites((draft) => {
        draft.folders = toggleFolderFavorite(draft.folders, directory);
      });
    }
  };
}

// src/host/load-folders.ts
var FOLDER_DISCOVERY_TIMEOUT_MS = 15000;
async function loadFolders(sources, { timeoutMs = FOLDER_DISCOVERY_TIMEOUT_MS } = {}) {
  const deadline = new AbortController;
  const timer = setTimeout(() => {
    deadline.abort(new Error(`The server did not answer within ${timeoutMs / 1000}s.`));
  }, timeoutMs);
  try {
    const projectSync = untilAborted(Promise.resolve().then(() => sources.projectSync()), deadline.signal).catch(() => {});
    const discovery = await discoverSessions({
      list: (input, requestOptions) => sources.listSessions(input, requestOptions),
      signal: deadline.signal
    });
    await projectSync;
    const projects = sources.projectList() ?? [];
    return { sessions: discovery.sessions, projects: [...projects], truncated: discovery.truncated };
  } finally {
    clearTimeout(timer);
    deadline.abort(new Error("Folder load finished."));
  }
}

// src/host/options.ts
var FOLDERS_BIND_OPTION = "foldersBind";
var DEFAULT_FOLDERS_BIND = "<leader>f";
function bindFromOption(value, fallback) {
  if (value === false)
    return false;
  if (typeof value === "string" && value.trim())
    return value.trim();
  return fallback;
}

// src/host/switch-folder.ts
function createFolderSwitcher(router) {
  return (directory) => {
    router.navigate({ type: "home", location: new FolderLocation(directory) });
  };
}

// src/host/setup.ts
function setupRecentFolders(host) {
  const favorites = createFavoritesStore(host.storage);
  const dialog = deferredDialog(host.ui.dialog);
  const layer = (factory) => host.keymap.layer(factory);
  const shortcut = (id) => host.keymap.shortcuts(id);
  const switchFolder = createFolderSwitcher(host.ui.router);
  const runExclusively = createFlowGate((error) => {
    host.ui.toast.show({ message: errorMessage(error), variant: "error" });
  });
  const picker = () => runFolderPicker({
    dialog,
    layer,
    shortcut,
    themeMode: host.themeMode,
    theme: () => host.theme,
    loadFolders: () => loadFolders({
      listSessions: (input, requestOptions) => host.client.session.list(input, requestOptions),
      projectSync: () => host.data.project.sync(),
      projectList: () => host.data.project.list()
    }),
    favorites: favorites.favorites,
    toggleFavorite: favorites.toggleFavorite,
    switchFolder,
    current: () => host.location?.directory,
    formatPath: (value) => host.ui.format.path(value),
    now: () => Date.now(),
    toast: (options) => host.ui.toast.show(options)
  });
  host.keymap.layer(() => ({
    mode: "global",
    commands: [
      {
        id: OPEN_COMMAND_ID,
        title: "Open recent folders",
        description: "Pick a recently opened folder (favorites pinned on top, grouped by day) and switch OpenCode to it.",
        group: "Recent Folders",
        palette: true,
        slash: { name: "folders", aliases: ["recent"] },
        suggested: true,
        bind: bindFromOption(host.options[FOLDERS_BIND_OPTION], DEFAULT_FOLDERS_BIND),
        run: runExclusively(picker)
      }
    ]
  }));
}

// tui.tsx
var recentFoldersTui = Plugin.define({
  id: TUI_PLUGIN_ID,
  setup(context) {
    setupRecentFolders(context);
  }
});
export {
  recentFoldersTui as default
};
