// Pure logic shared by the picker and its host wiring: no Solid, no host
// APIs, no I/O. Every module here is exercised by its test under tests/core.
export {
  DISCOVER_MAX_PAGES,
  DISCOVER_PAGE_SIZE,
  discoverSessions,
  type DiscoveredSession,
  type DiscoveryResult,
  type DiscoverSessionsOptions,
  type SessionListFn,
} from "./discovery.ts"
export { errorMessage } from "./errors.ts"
export { isFavorite, normalizeFavorites, toggleFolderFavorite } from "./favorites.ts"
export {
  buildFolderIndex,
  lastActiveOf,
  projectActive,
  projectDirectory,
  sessionDirectory,
  type FolderRecord,
} from "./folders.ts"
export { FolderLocation } from "./location.ts"
export {
  buildFolderRows,
  filterFolderEntries,
  type BuildFolderRowsOptions,
  type FolderEntry,
  type FolderHeader,
  type FolderRow,
  type FolderSummary,
} from "./rows.ts"
export { singleLine } from "./text.ts"
export { bucketLabel, formatRelativeTime } from "./time.ts"
