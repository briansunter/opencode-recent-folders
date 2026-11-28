import assert from "node:assert/strict"
import test from "node:test"
import { bucketLabel, formatRelativeTime } from "../../src/core/time.ts"
import { DAY, HOUR, MINUTE, NOW } from "../helpers/fixtures.ts"

test("formatRelativeTime renders recent times, then calendar dates with a year when needed", () => {
  assert.equal(formatRelativeTime(NOW, NOW - 10_000), "just now")
  assert.equal(formatRelativeTime(NOW, NOW - 5 * MINUTE), "5m ago")
  assert.equal(formatRelativeTime(NOW, NOW - 3 * HOUR), "3h ago")
  assert.equal(formatRelativeTime(NOW, NOW - 2 * DAY), "2d ago")
  assert.equal(formatRelativeTime(NOW, new Date(2026, 9, 1).getTime()), "Oct 1")
  assert.equal(formatRelativeTime(NOW, new Date(2025, 9, 1).getTime()), "Oct 1, 2025")
  assert.equal(formatRelativeTime(NOW, 0), "unknown")
  assert.equal(formatRelativeTime(NOW, NaN), "unknown")
  assert.equal(formatRelativeTime(NOW, undefined), "unknown")
})

test("formatRelativeTime rounds to the nearest unit and switches to dates at a week", () => {
  assert.equal(formatRelativeTime(NOW, NOW), "just now")
  assert.equal(formatRelativeTime(NOW, NOW - 44_000), "just now")
  assert.equal(formatRelativeTime(NOW, NOW - 45_000), "1m ago")
  assert.equal(formatRelativeTime(NOW, NOW + HOUR), "just now", "future timestamps read as just now")
  assert.equal(formatRelativeTime(NOW, NOW - 59 * MINUTE), "59m ago")
  assert.equal(formatRelativeTime(NOW, NOW - 59.5 * MINUTE), "1h ago", "rounds up across the unit boundary")
  assert.equal(formatRelativeTime(NOW, NOW - 23.5 * HOUR), "1d ago")
  assert.equal(formatRelativeTime(NOW, NOW - 6 * DAY), "6d ago")
  assert.equal(formatRelativeTime(NOW, NOW - 7 * DAY), "Oct 9")
})

test("bucketLabel groups by local calendar day with weekday labels for older days", () => {
  assert.equal(bucketLabel(NOW, NOW), "Today")
  assert.equal(bucketLabel(NOW, NOW - HOUR), "Today")
  assert.equal(bucketLabel(NOW, NOW + HOUR), "Today", "future timestamps bucket as Today")
  assert.equal(bucketLabel(NOW, NOW - DAY), "Yesterday")
  assert.equal(bucketLabel(NOW, NOW - 2 * DAY), "Wed, Oct 14")
  assert.equal(bucketLabel(NOW, new Date(2025, 9, 14).getTime()), "Tue, Oct 14, 2025")
  assert.equal(bucketLabel(NOW, 0), "Older")
  assert.equal(bucketLabel(NOW, NaN), "Older")
  assert.equal(bucketLabel(NOW, undefined), "Older")
})

test("bucketLabel compares local calendar days, not elapsed hours", () => {
  const lateToday = new Date(2026, 9, 16, 23, 30).getTime()
  const earlyToday = new Date(2026, 9, 16, 0, 30).getTime()
  assert.equal(bucketLabel(lateToday, earlyToday), "Today", "23 hours apart, still the same calendar day")
  const justAfterMidnight = new Date(2026, 9, 17, 1, 0).getTime()
  const beforeMidnight = new Date(2026, 9, 16, 23, 0).getTime()
  assert.equal(bucketLabel(justAfterMidnight, beforeMidnight), "Yesterday", "two hours apart, a different day")
})
