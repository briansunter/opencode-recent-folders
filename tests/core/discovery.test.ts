import assert from "node:assert/strict"
import test from "node:test"
import {
  DISCOVER_MAX_PAGES,
  DISCOVER_PAGE_SIZE,
  type DiscoverSessionsOptions,
  discoverSessions,
  type SessionListFn,
  untilAborted,
} from "../../src/core/discovery.ts"
import { discovered } from "../helpers/fixtures.ts"

type ListInput = Parameters<SessionListFn>[0]
type ListOptions = Parameters<SessionListFn>[1]
type ListPage = Awaited<ReturnType<SessionListFn>>

/** A page shaped like SessionsResponse; only the fields discovery reads. */
const listed = (data: readonly unknown[], cursor: { next?: string | null } = {}) =>
  ({ data, cursor }) as unknown as ListPage

const callsOf = (handler: (input: ListInput, options: ListOptions) => ListPage | Promise<ListPage>) => {
  const calls: Array<{ input: ListInput; options: ListOptions }> = []
  const list: SessionListFn = async (input, options) => {
    calls.push({ input, options })
    return handler(input, options)
  }
  return { calls, list }
}

test("discovery follows cursors until the server stops offering pages", async () => {
  const { calls, list } = callsOf(input => {
    if (input?.cursor === undefined) return listed([discovered("ses_a"), discovered("ses_b")], { next: "c2" })
    if (input.cursor === "c2") return listed([discovered("ses_c")], { next: null })
    throw new Error("unexpected cursor")
  })
  const result = await discoverSessions({ list })
  assert.deepEqual(
    result.sessions.map(entry => entry.id),
    ["ses_a", "ses_b", "ses_c"],
  )
  assert.equal(result.pages, 2)
  assert.equal(result.truncated, false)
  assert.deepEqual(
    calls.map(call => call.input),
    [
      { limit: 100, order: "desc" },
      { limit: 100, order: "desc", cursor: "c2" },
    ],
  )
})

test("discovery forwards the caller's signal on every page request", async () => {
  const controller = new AbortController()
  const { calls, list } = callsOf(input =>
    input?.cursor === undefined ? listed([discovered("ses_a")], { next: "c2" }) : listed([discovered("ses_b")]),
  )
  await discoverSessions({ list, signal: controller.signal })
  assert.equal(calls.length, 2)
  assert.ok(
    calls.every(call => call.options?.signal === controller.signal),
    "the abort signal reaches every page request",
  )
})

test("discovery deduplicates ids, skips malformed entries, and stops on empty pages", async () => {
  const { list } = callsOf(input => {
    if (input?.cursor === undefined) {
      return listed([discovered("ses_a"), discovered("ses_a"), null, { title: "no id" }, 7], { next: "c2" })
    }
    return listed([], { next: "c3" })
  })
  const result = await discoverSessions({ list })
  assert.deepEqual(
    result.sessions.map(entry => entry.id),
    ["ses_a"],
  )
  assert.equal(result.pages, 2)
  assert.equal(result.truncated, false)
})

test("discovery treats missing, null, and empty cursors as the end", async () => {
  for (const cursor of [undefined, null, ""] as const) {
    const { list } = callsOf(() => listed([discovered("ses_a")], { next: cursor }))
    const result = await discoverSessions({ list })
    assert.equal(result.pages, 1, `cursor ${JSON.stringify(cursor)} ends the walk`)
    assert.equal(result.truncated, false)
  }
})

test("discovery reports truncation when the page cap cuts the list short", async () => {
  let n = 0
  const { list } = callsOf(() => {
    n += 1
    return listed([discovered(`ses_${n}`)], { next: "more" })
  })
  const capped = await discoverSessions({ list, maxPages: 3, pageSize: 5 })
  assert.equal(capped.pages, 3)
  assert.equal(capped.truncated, true)
  assert.deepEqual(
    capped.sessions.map(entry => entry.id),
    ["ses_1", "ses_2", "ses_3"],
  )
})

test("discovery defaults to 1000 sessions across ten pages", async () => {
  assert.equal(DISCOVER_PAGE_SIZE * DISCOVER_MAX_PAGES, 1000)
  let pageCount = 0
  const { list } = callsOf(() => {
    pageCount += 1
    const offset = (pageCount - 1) * DISCOVER_PAGE_SIZE
    return listed(
      Array.from({ length: DISCOVER_PAGE_SIZE }, (_, index) => discovered(`ses_${offset + index}`)),
      { next: `cursor-${pageCount}` },
    )
  })
  const result = await discoverSessions({ list })
  assert.equal(result.pages, 10)
  assert.equal(result.sessions.length, 1000)
  assert.equal(result.truncated, true)
  assert.equal(result.sessions.at(-1)?.id, "ses_999")
})

test("discovery stays bounded when a broken server repeats one page", async () => {
  const { list } = callsOf(() => listed([discovered("ses_a")], { next: "same" }))
  const result = await discoverSessions({ list })
  assert.equal(result.pages, 10)
  assert.equal(result.truncated, true)
  assert.deepEqual(
    result.sessions.map(entry => entry.id),
    ["ses_a"],
    "repeated ids are deduplicated",
  )
})

test("discovery rejects page failures instead of returning a partial list", async () => {
  await assert.rejects(
    () =>
      discoverSessions({
        list: async () => {
          throw new Error("server down")
        },
      }),
    /server down/,
  )
  await assert.rejects(() => discoverSessions({} as unknown as DiscoverSessionsOptions), /required/)
  await assert.rejects(() => discoverSessions({ list: async () => listed([]), maxPages: 0 }), /positive integers/)
  await assert.rejects(() => discoverSessions({ list: async () => listed([]), pageSize: 1.5 }), /positive integers/)
})

test("discovery rejects on abort even when the list ignores the signal", async () => {
  const controller = new AbortController()
  const pending = discoverSessions({ list: (() => new Promise(() => {})) as never, signal: controller.signal })
  controller.abort(new Error("deadline"))
  await assert.rejects(pending, /deadline/)
})

test("an already-aborted signal rejects before any request", async () => {
  let calls = 0
  const list = (async () => {
    calls += 1
    return { data: [], cursor: {} }
  }) as never
  await assert.rejects(discoverSessions({ list, signal: AbortSignal.abort(new Error("gone")) }), /gone/)
  assert.equal(calls, 0)
})

test("untilAborted passes values and errors through and swallows late rejections", async () => {
  const controller = new AbortController()
  assert.equal(await untilAborted(Promise.resolve(1), controller.signal), 1)
  await assert.rejects(untilAborted(Promise.reject(new Error("boom")), controller.signal), /boom/)
  let rejectLate: (error: Error) => void = () => {}
  const late = new Promise<never>((_, reject) => {
    rejectLate = reject
  })
  const racing = untilAborted(late, controller.signal)
  controller.abort(new Error("stop"))
  await assert.rejects(racing, /stop/)
  rejectLate(new Error("late")) // must not become an unhandled rejection
  await new Promise(resolve => setTimeout(resolve, 5))
})
