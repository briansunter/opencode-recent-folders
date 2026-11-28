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
  assert.deepEqual(result, { sessions: [], projects: [] })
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
  assert.equal(fake.projectCalls.sync, 0, "projects are not consulted when discovery failed")
})
