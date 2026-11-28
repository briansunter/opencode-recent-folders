// Folder switching. The TUI router stores routes in a Solid store and applies
// navigations with `reconcile`. reconcile mutates plain objects in place, so
// navigating home → home with a plain `location` object keeps the store's
// `location` reference stable; the Home screen's effect (which reads only
// `route.location` and pushes it into the location provider) never re-runs,
// and the new directory is never synced. A class instance is not wrappable,
// so reconcile replaces the reference on every navigation, the effect runs,
// and the provider performs the same set + server sync the built-in open
// menu triggers with its direct location.set call. `directory` stays the only
// own enumerable field, so the value serializes exactly like a LocationRef.
export class FolderLocation {
  readonly directory: string

  constructor(directory: string) {
    this.directory = directory
  }
}
