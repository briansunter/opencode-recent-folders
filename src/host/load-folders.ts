import { discoverSessions, type SessionListFn, untilAborted } from "../core/index.ts"

/** A hung server must not wedge the command (and its busy guard) forever. */
export const FOLDER_DISCOVERY_TIMEOUT_MS = 15_000

export type FolderSources = {
  /** `client.session.list`, bound to the client that owns it. */
  readonly listSessions: SessionListFn
  readonly projectSync: () => Promise<unknown>
  readonly projectList: () => readonly unknown[] | undefined
}

export type LoadedFolders = {
  sessions: unknown[]
  projects: unknown[]
  /** True when discovery hit its page cap and older sessions were left out. */
  truncated: boolean
}

/**
 * Global session discovery plus the project cache. The TUI's own session
 * cache only holds sessions this instance has loaded, so a fresh directory
 * would list nothing; ask the server instead. Projects add directories that
 * were opened without a session. A failed or slow project sync degrades to
 * whatever the cache already holds: the session list is the primary source,
 * and a partial picker still works. Session page failures do not degrade —
 * the caller reports them instead of showing a partial list as complete.
 *
 * The whole load shares one deadline (`timeoutMs`, 15s by default): the
 * project sync runs alongside discovery, and neither a hung page request nor a
 * hung sync can keep the picker (and its busy guard) waiting past it.
 */
export async function loadFolders(
  sources: FolderSources,
  { timeoutMs = FOLDER_DISCOVERY_TIMEOUT_MS }: { readonly timeoutMs?: number } = {},
): Promise<LoadedFolders> {
  const deadline = new AbortController()
  const timer = setTimeout(() => {
    deadline.abort(new Error(`The server did not answer within ${timeoutMs / 1000}s.`))
  }, timeoutMs)
  try {
    // Never rejects: a failed or timed-out sync falls back to the cache.
    const projectSync = untilAborted(
      Promise.resolve().then(() => sources.projectSync()),
      deadline.signal,
    ).catch(() => {})
    const discovery = await discoverSessions({
      list: (input, requestOptions) => sources.listSessions(input, requestOptions),
      signal: deadline.signal,
    })
    await projectSync
    const projects = sources.projectList() ?? []
    return { sessions: discovery.sessions, projects: [...projects], truncated: discovery.truncated }
  } finally {
    clearTimeout(timer)
    // Releases a project sync still pending after a failed discovery.
    deadline.abort(new Error("Folder load finished."))
  }
}
