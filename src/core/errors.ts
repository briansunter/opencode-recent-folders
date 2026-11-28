// Error rendering. Rejections that cross an RPC boundary arrive as plain
// objects (e.g. { _tag: "RpcError", type, message, data }), not Error
// instances, so String(error) renders "[object Object]". Extract only
// known-safe string fields; the rest of the object is never serialized —
// an RpcError's `data` payload can carry request contents that must not be
// dumped into a toast or dialog.

/** The trimmed string at `key`, or "" when the value is not a string. */
function stringField(value: object, key: string): string {
  const field = (value as Record<string, unknown>)[key]
  return typeof field === "string" ? field.trim() : ""
}

/** A display-safe message for anything a promise may reject with. */
export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error.trim() || "Unknown error."
  if (error !== null && typeof error === "object") {
    const message = stringField(error, "message")
    if (message) return message
    for (const field of ["_tag", "type", "code"]) {
      const tag = stringField(error, field)
      if (tag) return `${tag} (no message).`
    }
    return "Unknown error."
  }
  if (error === undefined || error === null) return "Unknown error."
  return String(error) || "Unknown error."
}
