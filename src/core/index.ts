// Pure logic shared by the picker and its host wiring: no Solid, no host
// APIs, no I/O. Every module here is exercised by its test under tests/core.
export {
  DISCOVER_MAX_PAGES,
  DISCOVER_PAGE_SIZE,
  type DiscoveredSession,
  type DiscoverSessionsOptions,
  type DiscoveryResult,
  discoverSessions,
  type SessionListFn,
  untilAborted,
} from "./discovery.ts"
export { errorMessage } from "./errors.ts"
export { isFavorite, normalizeFavorites, toggleFolderFavorite } from "./favorites.ts"
export {
  buildFolderIndex,
  type FolderRecord,
  lastActiveOf,
  projectActive,
  projectDirectory,
  sessionDirectory,
} from "./folders.ts"
export { FolderLocation } from "./location.ts"
export {
  type BuildFolderRowsOptions,
  buildFolderRows,
  type FolderEntry,
  type FolderHeader,
  type FolderRow,
  type FolderSummary,
  filterFolderEntries,
} from "./rows.ts"
export { singleLine } from "./text.ts"
export { bucketLabel, formatRelativeTime } from "./time.ts"
