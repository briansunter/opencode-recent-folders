// Folder discovery: session and project records arrive from the server as
// untrusted wire shapes, so every field is read through a guard instead of
// being assumed. One folder record is produced per directory.

/** One folder, merged from every session and project pointing at it. */
export type FolderRecord = {
  directory: string
  lastActive: number
  sessionCount: number
  lastTitle: string
  projectName: string
  fromProject: boolean
}

/** Reads a property off an unknown wire value without assuming its shape. */
function field(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined
  return (value as Record<string, unknown>)[key]
}

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

/** The highest finite timestamp among `keys`; 0 when none is valid. */
function latestTimestamp(time: unknown, keys: readonly string[]): number {
  if (typeof time !== "object" || time === null) return 0
  let best = 0
  for (const key of keys) {
    const value = (time as Record<string, unknown>)[key]
    if (typeof value === "number" && Number.isFinite(value) && value > best) best = value
  }
  return best
}

/** Highest of time.viewed, time.updated, time.created; 0 when none is valid. */
export function lastActiveOf(session: unknown): number {
  return latestTimestamp(field(session, "time"), ["viewed", "updated", "created"])
}

/**
 * The session's directory: location.directory, then the legacy directory
 * when location.directory is missing, blank, or not a string.
 */
export function sessionDirectory(session: unknown): string {
  return trimmed(field(field(session, "location"), "directory")) || trimmed(field(session, "directory"))
}

// The synthetic global project ("/") is not a folder anyone can open; the
// built-in open menu filters it out the same way.
export function projectDirectory(project: unknown): string {
  const canonical = trimmed(field(project, "canonical"))
  return canonical === "/" ? "" : canonical
}

/** Highest of time.active, time.updated, time.created; 0 when none is valid. */
export function projectActive(project: unknown): number {
  return latestTimestamp(field(project, "time"), ["active", "updated", "created"])
}

/**
 * Merges sessions and projects into one folder record per directory.
 * Sessions contribute per-directory counts, the title of the most recent
 * session that has one, and recency from time.viewed/updated/created;
 * projects add directories that were opened without a session and their
 * time.active.
 *
 * @param sessions newest first, as returned by `client.session.list`
 * @param projects the host's project cache
 */
export function buildFolderIndex(
  sessions: readonly unknown[] | undefined,
  projects: readonly unknown[] | undefined,
): FolderRecord[] {
  const folders = new Map<string, FolderRecord>()
  // Activity of the newest titled session per directory: an untitled newest
  // session must not hide the newest title that is available.
  const titleActivity = new Map<string, number>()
  for (const session of Array.isArray(sessions) ? sessions : []) {
    const directory = sessionDirectory(session)
    if (!directory) continue
    const lastActive = lastActiveOf(session)
    const lastTitle = trimmed(field(session, "title"))
    const existing = folders.get(directory)
    if (!existing) {
      folders.set(directory, {
        directory,
        lastActive,
        sessionCount: 1,
        lastTitle,
        projectName: "",
        fromProject: false,
      })
      if (lastTitle) titleActivity.set(directory, lastActive)
      continue
    }
    existing.sessionCount += 1
    if (lastActive >= existing.lastActive) existing.lastActive = lastActive
    // Strictly newer only: sessions arrive newest first, so on a tie (or two
    // missing timestamps) the session seen first keeps its title.
    const newestTitle = titleActivity.get(directory)
    if (lastTitle && (newestTitle === undefined || lastActive > newestTitle)) {
      existing.lastTitle = lastTitle
      titleActivity.set(directory, lastActive)
    }
  }
  for (const project of Array.isArray(projects) ? projects : []) {
    const directory = projectDirectory(project)
    if (!directory) continue
    const lastActive = projectActive(project)
    const name = trimmed(field(project, "name"))
    const existing = folders.get(directory)
    if (!existing) {
      folders.set(directory, {
        directory,
        lastActive,
        sessionCount: 0,
        lastTitle: "",
        projectName: name,
        fromProject: true,
      })
      continue
    }
    existing.lastActive = Math.max(existing.lastActive, lastActive)
    existing.fromProject = true
    if (!existing.projectName) existing.projectName = name
  }
  return [...folders.values()]
}
