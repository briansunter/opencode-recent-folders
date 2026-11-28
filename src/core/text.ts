/**
 * Collapses every run of whitespace into one space, trims, and shortens to
 * `limit` characters with an ellipsis. Used for the one-line metadata under
 * each folder row.
 */
export function singleLine(text: unknown, limit: number): string {
  const collapsed = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim()
  return collapsed.length > limit ? `${collapsed.slice(0, limit - 1).trimEnd()}…` : collapsed
}
