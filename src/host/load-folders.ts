import { discoverSessions, type SessionListFn } from "../core/index.ts"

/** A hung server must not wedge the command (and its busy guard) forever. */
export const FOLDER_DISCOVERY_TIMEOUT_MS = 15_000

export type FolderSources = {
  /** `client.session.list`, bound to the client that owns it. */
  readonly listSessions: SessionListFn
  readonly projectSync: () => Promise<unknown>
  readonly projectList: () => readonly unknown[] | undefined
}

/**
 * Global session discovery plus the project cache. The TUI's own session
 * cache only holds sessions this instance has loaded, so a fresh directory
 * would list nothing; ask the server instead. Projects add directories that
 * were opened without a session. A failed project sync degrades to whatever
 * the cache already holds: the session list is the primary source, and a
 * partial picker still works. Session page failures do not degrade — the
 * caller reports them instead of showing a partial list as complete.
 */
export async function loadFolders(sources: FolderSources): Promise<{ sessions: unknown[]; projects: unknown[] }> {
  const discovery = await discoverSessions({
    list: (input, requestOptions) => sources.listSessions(input, requestOptions),
    signal: AbortSignal.timeout(FOLDER_DISCOVERY_TIMEOUT_MS),
  })
  let projects: readonly unknown[] = []
  try {
    await sources.projectSync()
    projects = sources.projectList() ?? []
  } catch {
    projects = sources.projectList() ?? []
  }
  return { sessions: discovery.sessions, projects: [...projects] }
}
