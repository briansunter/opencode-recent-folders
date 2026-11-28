/**
 * One interactive flow at a time; re-running a command while its dialog is
 * open is ignored instead of stacking a second modal. A flow that rejects is
 * reported through `onError` — never swallowed — and the guard always
 * releases, so a failed dialog cannot lock the command out.
 */
export function createFlowGate(onError: (error: unknown) => void) {
  let busy = false
  return (flow: () => Promise<unknown>) => (): void => {
    if (busy) return
    busy = true
    void Promise.resolve()
      .then(flow)
      .catch(onError)
      .finally(() => {
        busy = false
      })
  }
}
