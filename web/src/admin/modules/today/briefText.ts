// Words for the AI brief panel on Today. No React here (briefText.test.ts).
import type { AgentSuggestion } from '../../core/types'

// 8 -> "8 AM", 0 -> "12 AM", 12 -> "12 PM", 20 -> "8 PM".
export function hourText(h: number): string {
  const suffix = h < 12 ? 'AM' : 'PM'
  const n = h % 12 === 0 ? 12 : h % 12
  return `${n} ${suffix}`
}

// What the panel says when there is no brief yet today.
export function noBriefText(briefHour: number, blocked: string): string {
  if (blocked) return blocked
  return `Today's brief is written by itself after ${hourText(briefHour)} (Bangladesh time), when the site is next checked. You can also write it now.`
}

// Suggestions from today's brief first, then older ones still open.
export function splitSuggestions(list: AgentSuggestion[], briefRunId: number | undefined) {
  return {
    today: list.filter((s) => s.runId === briefRunId),
    older: list.filter((s) => s.runId !== briefRunId),
  }
}
