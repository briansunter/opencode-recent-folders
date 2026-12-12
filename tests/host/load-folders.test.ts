import assert from "node:assert/strict"
import test from "node:test"
import { FOLDER_DISCOVERY_TIMEOUT_MS, type FolderSources, loadFolders } from "../../src/host/load-folders.ts"
import { fakeHost } from "../helpers/fake-host.ts"
import { NOW, session } from "../helpers/fixtures.ts"

const sources = (overrides: Partial<FolderSources> = {}): FolderSources => ({
  listSessions: async () => ({ data: [], cursor: {} }) as never,
  projectSync: async () => {},
  projectList: () => [],
  ...overrides,
})

test("loadFolders discovers sessions through the server and merges the project cache", async () => {
  const fake = fakeHost({
    sessions: [session("a", "/code/app", { updated: NOW }, "Fix login")],
    projects: [{ canonical: "/code/app", name: "app" }],
  })
  const result = await loadFolders({
    listSessions: fake.host.client.session.list,
    projectSync: fake.host.data.project.sync,
    projectList: fake.host.data.project.list,
  })
  assert.equal(result.sessions.length, 1)
  assert.deepEqual(result.projects, [{ canonical: "/code/app", name: "app" }])
  assert.deepEqual(
    fake.sessionCalls.map(call => call.input),
    [{ limit: 100, order: "desc" }],
  )
  const options = fake.sessionCalls[0]?.options as { signal?: AbortSignal } | undefined
  assert.ok(options?.signal instanceof AbortSignal, "discovery carries an abort signal")
  assert.equal(fake.projectCalls.sync, 1, "the project cache is refreshed once")
  assert.equal(FOLDER_DISCOVERY_TIMEOUT_MS, 15_000)
})

test("a failed project sync falls back to the cached projects", async () => {
  const fake = fakeHost({ projects: [{ canonical: "/code/app" }], projectSyncError: new Error("offline") })
  const result = await loadFolders({
    listSessions: fake.host.client.session.list,
    projectSync: fake.host.data.project.sync,
    projectList: fake.host.data.project.list,
  })
  assert.deepEqual(result.projects, [{ canonical: "/code/app" }])
  assert.equal(fake.projectCalls.list, 1)
})

test("a missing project cache becomes an empty list", async () => {
  const result = await loadFolders(sources({ projectList: () => undefined }))
  assert.deepEqual(result, { sessions: [], projects: [], truncated: false })
})

test("session failures propagate instead of degrading to a partial list", async () => {
  const fake = fakeHost({ sessionListError: new Error("server down") })
  await assert.rejects(
    () =>
      loadFolders({
        listSessions: fake.host.client.session.list,
        projectSync: fake.host.data.project.sync,
        projectList: fake.host.data.project.list,
      }),
    /server down/,
  )
  assert.equal(fake.projectCalls.list, 0, "no partial project list is returned when discovery failed")
})

test("a session list that ignores the abort signal still times out", async () => {
  const started = Date.now()
  await assert.rejects(
    () =>
      loadFolders(
        sources({
          // Never settles and never looks at the signal.
          listSessions: (() => new Promise(() => {})) as never,
        }),
        { timeoutMs: 20 },
      ),
    /did not answer within/,
  )
  assert.ok(Date.now() - started < 2_000, "the deadline, not the hung request, ends the load")
})

test("a hung project sync falls back to the cached projects at the deadline", async () => {
  const result = await loadFolders(
    sources({
      listSessions: async () => ({ data: [session("a", "/code/app", { updated: NOW })], cursor: {} }) as never,
      projectSync: () => new Promise(() => {}),
      projectList: () => [{ canonical: "/code/cached" }],
    }),
    { timeoutMs: 20 },
  )
  assert.equal(result.sessions.length, 1)
  assert.deepEqual(result.projects, [{ canonical: "/code/cached" }])
})

test("the project sync runs alongside session discovery", async () => {
  const order: string[] = []
  let releaseList: () => void = () => {}
  const listed = new Promise<void>(resolve => {
    releaseList = resolve
  })
  const loading = loadFolders(
    sources({
      listSessions: (async () => {
        order.push("list")
        await listed
        return { data: [], cursor: {} }
      }) as never,
      projectSync: async () => {
        order.push("sync")
        releaseList()
      },
    }),
  )
  assert.deepEqual(await loading, { sessions: [], projects: [], truncated: false })
  assert.deepEqual(order.sort(), ["list", "sync"], "the sync started before the first page finished")
})

test("a capped discovery reports truncation", async () => {
  let page = 0
  const result = await loadFolders(
    sources({
      listSessions: (async () => {
        page += 1
        return { data: [session(`s${page}`, `/code/${page}`, { updated: NOW - page })], cursor: { next: `c${page}` } }
      }) as never,
    }),
  )
  assert.equal(result.truncated, true)
  assert.equal(result.sessions.length, 10)
})

test("a failed discovery does not wait for a hung project sync", async () => {
  const started = Date.now()
  const failing = loadFolders(
    sources({
      listSessions: (async () => {
        throw new Error("server down")
      }) as never,
      projectSync: () => new Promise(() => {}),
    }),
    { timeoutMs: 60_000 },
  )
  await assert.rejects(failing, /server down/)
  assert.ok(Date.now() - started < 2_000, "the failure is reported without waiting for the deadline")
})
