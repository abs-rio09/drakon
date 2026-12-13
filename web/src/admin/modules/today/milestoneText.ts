import { countOf } from '../../../lib/text.ts'

// Text for one interest milestone on the Today page (GET /api/admin/dashboard,
// written by the hourly sweep). Pure functions, tested in milestoneText.test.ts.

export type MilestoneLike = { percent: number; interested: number; goal: number }

// "reached its goal: 100 of 100 interested" or "is halfway to its goal: 51 of 100 interested".
export function milestoneText(m: MilestoneLike): string {
  const count = `${m.interested} of ${m.goal} interested`
  if (m.percent >= 100) return `reached its goal: ${count}. Time to plan the first batch.`
  if (m.percent === 50) return `is halfway to its goal: ${count}`
  return `passed ${m.percent}% of its goal: ${count}`
}

// "just now" (under an hour), "1 hour ago", "3 days ago".
export function agoText(at: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - new Date(at).getTime()) / 60_000))
  if (minutes < 60) return 'just now'
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return countOf(hours, 'hour') + ' ago'
  return countOf(Math.floor(hours / 24), 'day') + ' ago'
}
