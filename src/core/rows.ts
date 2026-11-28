// Presentation model: a flat list of section headers and selectable folder
// rows. The view renders one element per entry, so highlight-following scroll
// math and keyboard navigation can share the same indexing.
import type { FolderRecord } from "./folders.ts"
import { normalizeFavorites } from "./favorites.ts"
import { bucketLabel, formatRelativeTime } from "./time.ts"

/** The folder fields a row renders; `fromProject` stays in the index. */
export type FolderSummary = Omit<FolderRecord, "fromProject">

export type FolderRow = {
  readonly kind: "row"
  readonly id: string
  readonly directory: string
  readonly display: string
  readonly lastActive: number
  readonly updated: string
  readonly sessionCount: number
  readonly lastTitle: string
  readonly projectName: string
  readonly favorite: boolean
  readonly current: boolean
}

export type FolderHeader = {
  readonly kind: "header"
  readonly id: string
  readonly label: string
  /** Matching rows in this section; recounted whenever the list is filtered. */
  count: number
}

export type FolderEntry = FolderHeader | FolderRow

export type BuildFolderRowsOptions = {
  readonly favorites?: readonly string[]
  readonly now?: number
  readonly formatPath?: (value: string) => string
  readonly current?: string
}

function rowFor(
  folder: FolderSummary,
  {
    favorite,
    now,
    formatPath,
    current,
  }: { favorite: boolean; now: number; formatPath: (value: string) => string; current: string | undefined },
): FolderRow {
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
    current: typeof current === "string" && current !== "" && current === folder.directory,
  }
}

/**
 * Builds the dialog entries: a "★ Favorites" section first (favorites are
 * pinned there and not repeated below), then date sections from most to least
 * recent, each sorted by last activity. Favorites that no longer appear in
 * the recent index are still listed (they persist in storage).
 */
export function buildFolderRows(
  index: readonly FolderSummary[] | undefined,
  { favorites = [], now = Date.now(), formatPath = value => value, current }: BuildFolderRowsOptions = {},
): FolderEntry[] {
  const favoriteSet = new Set(normalizeFavorites(favorites))
  const summary = Array.isArray(index) ? index : []
  const byDirectory = new Map(summary.map(folder => [folder.directory, folder] as const))
  const favoriteRows = [...favoriteSet].map(directory => {
    const folder: FolderSummary = byDirectory.get(directory) ?? {
      directory,
      lastActive: 0,
      sessionCount: 0,
      lastTitle: "",
      projectName: "",
    }
    return rowFor(folder, { favorite: true, now, formatPath, current })
  })
  favoriteRows.sort(
    (left, right) => right.lastActive - left.lastActive || left.directory.localeCompare(right.directory),
  )
  const rest = summary
    .filter(folder => !favoriteSet.has(folder.directory))
    .sort((left, right) => right.lastActive - left.lastActive || left.directory.localeCompare(right.directory))

  const entries: FolderEntry[] = []
  if (favoriteRows.length) {
    entries.push({ kind: "header", id: "section:favorites", label: "★ Favorites", count: favoriteRows.length })
    entries.push(...favoriteRows)
  }
  let label: string | undefined
  let header: FolderHeader | undefined
  for (const folder of rest) {
    const next = bucketLabel(now, folder.lastActive)
    if (next !== label) {
      label = next
      header = { kind: "header", id: `section:${label}`, label, count: 0 }
      entries.push(header)
    }
    if (header) header.count += 1
    entries.push(rowFor(folder, { favorite: false, now, formatPath, current }))
  }
  return entries
}

/**
 * Every whitespace-separated term must match the directory, its display form,
 * the last session title, or the project name (case-insensitive). Section
 * headers survive only while they still have matching rows, with recounted
 * totals.
 */
export function filterFolderEntries(
  query: unknown,
  entries: readonly FolderEntry[] | undefined,
): readonly FolderEntry[] {
  const terms = String(query ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  const list = Array.isArray(entries) ? entries : []
  if (!terms.length) return list
  const kept: FolderEntry[] = []
  let pending: FolderHeader | undefined
  for (const entry of list) {
    if (entry.kind === "header") {
      pending = { ...entry, count: 0 }
      continue
    }
    const haystack =
      `${entry.directory ?? ""}\n${entry.display ?? ""}\n${entry.lastTitle ?? ""}\n${entry.projectName ?? ""}`.toLowerCase()
    if (!terms.every(term => haystack.includes(term))) continue
    if (pending) {
      kept.push(pending)
      pending = undefined
    }
    kept.push(entry)
  }
  for (let position = 0; position < kept.length; position++) {
    const entry = kept[position]
    if (!entry || entry.kind !== "header") continue
    let count = 0
    for (let next = position + 1; next < kept.length; next++) {
      const row = kept[next]
      if (!row || row.kind === "header") break
      count += 1
    }
    kept[position] = { ...entry, count }
  }
  return kept
}
