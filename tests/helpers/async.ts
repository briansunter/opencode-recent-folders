/** Lets pending macrotasks (the deferred dialog, storage writes) run. */
export const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0))

export const settle = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

/** Polls until `predicate` holds, failing after `timeoutMs`. */
export async function waitFor(predicate: () => boolean, timeoutMs = 2_000): Promise<void> {
  const started = Date.now()
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error("Timed out waiting for the expected state.")
    await settle(5)
  }
}
