// Relative times ("5m ago") and calendar-day section labels ("Yesterday",
// "Wed, Oct 14"). Both format against a caller-supplied `now`, so the picker
// renders deterministically and the tests do not depend on the clock.

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const

const weekdayOf = (date: Date): string => WEEKDAYS[date.getDay()] ?? ""
const monthOf = (date: Date): string => MONTHS[date.getMonth()] ?? ""

/**
 * "just now", "5m ago", "3h ago", "2d ago", then a calendar date ("Oct 1",
 * "Oct 1, 2025" when the year differs). Timestamps in the future read as
 * "just now"; missing or invalid ones read as "unknown".
 */
export function formatRelativeTime(now: number, then: unknown): string {
  if (typeof then !== "number" || !Number.isFinite(then) || then <= 0) return "unknown"
  const seconds = Math.max(0, Math.round((now - then) / 1000))
  if (seconds < 45) return "just now"
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days}d ago`
  const date = new Date(then)
  const label = `${monthOf(date)} ${date.getDate()}`
  return date.getFullYear() === new Date(now).getFullYear() ? label : `${label}, ${date.getFullYear()}`
}

function startOfDay(ms: number): number {
  const date = new Date(ms)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/**
 * Section label for a timestamp relative to `now`, by local calendar day:
 * "Today", "Yesterday", then "Wed, Oct 14" (with the year appended when it
 * differs from the current year). Future timestamps bucket as Today; missing
 * or invalid ones as "Older".
 */
export function bucketLabel(now: number, then: unknown): string {
  if (typeof then !== "number" || !Number.isFinite(then) || then <= 0) return "Older"
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86_400_000)
  if (days <= 0) return "Today"
  if (days === 1) return "Yesterday"
  const date = new Date(then)
  const label = `${weekdayOf(date)}, ${monthOf(date)} ${date.getDate()}`
  return date.getFullYear() === new Date(now).getFullYear() ? label : `${label}, ${date.getFullYear()}`
}
