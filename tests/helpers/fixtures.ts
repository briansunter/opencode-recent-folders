// Shared fixtures. The clock is pinned to Friday, Oct 16 2026 14:30 local
// time so relative-time assertions never depend on the wall clock; every
// timestamp below is relative to it.

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR
export const NOW = new Date(2026, 9, 16, 14, 30).getTime()

/** A session record shaped like `client.session.list` returns them. */
export const session = (id: string, directory: string, time: Record<string, unknown>, title = "") => ({
  id,
  title,
  location: { directory },
  time,
})

/** A session as returned inside a discovery page. */
export const discovered = (id: string, directory = "/code/app") => session(id, directory, { updated: 1 })

/** Four folders covering favorites, three day buckets, and project-only data. */
export const folderIndexFixture = () => [
  { directory: "/code/app", lastActive: NOW - MINUTE, sessionCount: 3, lastTitle: "Fix login bug", projectName: "app" },
  { directory: "/code/docs", lastActive: NOW - DAY, sessionCount: 1, lastTitle: "", projectName: "" },
  { directory: "/code/old", lastActive: NOW - 2 * DAY, sessionCount: 0, lastTitle: "", projectName: "" },
  { directory: "/code/zeta", lastActive: NOW - 2 * DAY - MINUTE, sessionCount: 2, lastTitle: "", projectName: "" },
]
