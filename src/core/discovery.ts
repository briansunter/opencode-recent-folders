// Session discovery. The TUI's data.session.list() cache only holds sessions
// this particular UI has already loaded, so folder discovery asks the server
// directly through client.session.list. Scope is deliberately global: passing
// no directory/project/subpath filter returns every session the connected
// server manages, across all locations. Pages follow the documented cursor
// contract ({ data, cursor: { next } }) and are capped so a server that keeps
// returning cursors cannot loop forever; entries are deduplicated by ID so a
// repeating page also stays bounded. Unlike the session picker, child
// (subagent) sessions are kept: they share their parent's directory, and
// their timestamps still mark activity in that folder.
import type { Context } from "@opencode/plugin/tui/context"

/** The slice of the client discovery needs: `client.session.list`. */
export type SessionListFn = Context["client"]["session"]["list"]
type SessionPage = Awaited<ReturnType<SessionListFn>>
export type DiscoveredSession = SessionPage["data"][number]

export const DISCOVER_PAGE_SIZE = 100
export const DISCOVER_MAX_PAGES = 10

export type DiscoverSessionsOptions = {
  readonly list: SessionListFn
  readonly pageSize?: number
  readonly maxPages?: number
  /**
   * Aborts in-flight page requests; discovery rejects instead of truncating.
   * Discovery rejects as soon as the signal aborts, even if `list` ignores it.
   */
  readonly signal?: AbortSignal
}

export type DiscoveryResult = {
  readonly sessions: DiscoveredSession[]
  readonly pages: number
  /** True when the page cap cut the list short. */
  readonly truncated: boolean
}

/**
 * Discovers sessions globally through cursor-paginated `client.session.list`
 * calls, newest-first, up to `pageSize` * `maxPages` sessions (1000 by
 * default).
 */
export async function discoverSessions({
  list,
  pageSize = DISCOVER_PAGE_SIZE,
  maxPages = DISCOVER_MAX_PAGES,
  signal,
}: DiscoverSessionsOptions): Promise<DiscoveryResult> {
  if (typeof list !== "function") throw new Error("A client session list function is required for discovery.")
  if (!Number.isInteger(pageSize) || pageSize < 1 || !Number.isInteger(maxPages) || maxPages < 1) {
    throw new Error("Discovery pageSize and maxPages must be positive integers.")
  }
  const sessions: DiscoveredSession[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  let more = false
  let pages = 0
  while (pages < maxPages) {
    const input: { limit: number; order: "desc"; cursor?: string } = { limit: pageSize, order: "desc" }
    if (cursor !== undefined) input.cursor = cursor
    // Page failures reject: callers must report them instead of silently
    // showing a partial list as if it were complete.
    signal?.throwIfAborted()
    const page = await untilAborted(list(input, { signal }), signal)
    pages += 1
    const data: readonly unknown[] = Array.isArray(page?.data) ? page.data : []
    for (const session of data) {
      if (!session || typeof session !== "object") continue
      const id = (session as { id?: unknown }).id
      if (typeof id !== "string" || seen.has(id)) continue
      seen.add(id)
      sessions.push(session as DiscoveredSession)
    }
    const next = typeof page?.cursor?.next === "string" && page.cursor.next ? page.cursor.next : undefined
    if (next === undefined || data.length === 0) {
      more = false
      break
    }
    cursor = next
    more = true
  }
  return { sessions, pages, truncated: more }
}

/**
 * Settles with `promise`, or rejects with the abort reason as soon as
 * `signal` aborts — whichever comes first. A client that ignores the signal
 * therefore cannot hang the caller. A late rejection of the abandoned promise
 * is swallowed so it never surfaces as an unhandled rejection.
 */
export function untilAborted<T>(promise: PromiseLike<T> | T, signal: AbortSignal | undefined): Promise<T> {
  const settled = Promise.resolve(promise)
  if (!signal) return settled
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      settled.catch(() => {})
      reject(signal.reason)
    }
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener("abort", onAbort, { once: true })
    settled.then(
      value => {
        signal.removeEventListener("abort", onAbort)
        resolve(value)
      },
      error => {
        signal.removeEventListener("abort", onAbort)
        reject(error)
      },
    )
  })
}
