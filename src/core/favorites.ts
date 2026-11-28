// Favorites are persisted by the host as JSON, so a value read back may be
// anything an older version or a hand edit left behind. Normalizing on every
// read keeps every consumer honest.

/** Valid, trimmed, de-duplicated directory list; corrupt entries are dropped. */
export function normalizeFavorites(value: unknown): string[] {
  const list = Array.isArray(value) ? value : []
  const seen = new Set<string>()
  const folders: string[] = []
  for (const entry of list) {
    if (typeof entry !== "string") continue
    const directory = entry.trim()
    if (!directory || seen.has(directory)) continue
    seen.add(directory)
    folders.push(directory)
  }
  return folders
}

export function isFavorite(folders: unknown, directory: string): boolean {
  return normalizeFavorites(folders).includes(directory)
}

/** Adds or removes one directory, returning a new list (never mutates). */
export function toggleFolderFavorite(folders: unknown, directory: unknown): string[] {
  const current = normalizeFavorites(folders)
  if (typeof directory !== "string" || !directory.trim()) return current
  const clean = directory.trim()
  return current.includes(clean) ? current.filter(entry => entry !== clean) : [...current, clean]
}
