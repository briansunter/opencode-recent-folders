// Deterministic fake for the host dialog surface the picker uses
// (ui.dialog.show/set/clear/alert). show/set follow the host DialogProvider
// contract: showing replaces the stack (firing the previous entry's onClose),
// clear fires every onClose, and closeShow simulates the host's dialog Escape
// (onClose, then the entry is gone). The rendered element is opaque here; the
// real-UI harness mounts whatever render function the latest show carries.
export type ShownDialog = { readonly render: () => unknown; readonly onClose?: () => void }
export type DialogCall = { readonly kind: "show" | "alert" }
export type AlertCall = {
  readonly options: { readonly title: string; readonly message: string }
  readonly resolve: () => void
}

export type FakeDialog = ReturnType<typeof fakeDialog>

export function fakeDialog() {
  const shows: ShownDialog[] = []
  const setCalls: Array<{ size?: "medium" | "large" | "xlarge"; centered?: boolean }> = []
  const alerts: AlertCall[] = []
  let shown: ShownDialog[] = []
  let clearCount = 0
  let waiters: Array<() => void> = []
  const calls: DialogCall[] = []
  let seen = 0

  const ping = () => {
    const ready = waiters
    waiters = []
    for (const waiter of ready) waiter()
  }
  const record = (kind: DialogCall["kind"]) => {
    calls.push({ kind })
    ping()
  }

  const dialog = {
    show(render: () => unknown, onClose?: () => void) {
      for (const item of shown) item.onClose?.()
      shown = [{ render, onClose }]
      shows.push({ render, onClose })
      record("show")
    },
    set(options: { size?: "medium" | "large" | "xlarge"; centered?: boolean }) {
      setCalls.push(options)
    },
    clear() {
      clearCount += 1
      for (const item of shown) item.onClose?.()
      shown = []
    },
    alert(options: { title: string; message: string }) {
      return new Promise<void>(resolve => {
        alerts.push({ options, resolve })
        record("alert")
      })
    },
  }

  return {
    dialog,
    shows,
    setCalls,
    alerts,
    clearCount: () => clearCount,
    currentShow: () => shown.at(-1),
    // Simulates the host's dialog Escape: the active show entry's onClose
    // fires and the entry is popped, exactly as DialogProvider does.
    closeShow() {
      const item = shown.pop()
      item?.onClose?.()
    },
    closeAlert() {
      alerts.at(-1)?.resolve()
    },
    // Resolves with the kind of the newest dialog call once one is made.
    async next(): Promise<{ kind: DialogCall["kind"] | "none" }> {
      while (calls.length <= seen) await new Promise<void>(resolve => waiters.push(resolve))
      seen = calls.length
      return { kind: calls.at(-1)?.kind ?? "none" }
    },
  }
}
