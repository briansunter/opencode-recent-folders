// Plugin options are user-supplied JSON, so read them defensively.

/** Option that sets the automatic binding for the open command. */
export const FOLDERS_BIND_OPTION = "foldersBind"

/** Default binding: `<leader>f` (with the default leader, ctrl+x f). */
export const DEFAULT_FOLDERS_BIND = "<leader>f"

/**
 * A command binding from the plugin options: `false` disables the automatic
 * binding, a non-blank string (trimmed) replaces it, anything else keeps the
 * default.
 */
export function bindFromOption(value: unknown, fallback: string): string | false {
  if (value === false) return false
  if (typeof value === "string" && value.trim()) return value.trim()
  return fallback
}
