// Pure logic of the Launch pages (no React), checked by race.test.ts.
import { countOf } from '../../../lib/text.ts'
import { parseTaka } from '../../core/format.ts'
import type { AdminVariant, BatchLine } from '../../core/types'

// How full the progress bar is, 0 to 100 (a reached goal stays at 100).
export function percentOf(interested: number, goal: number): number {
  if (goal <= 0) return 0
  return Math.min(100, Math.floor((interested * 100) / goal))
}

// Days until the goal at the pace of the last `paceDays` days, rounded up.
// null when the goal is reached or nobody signed up lately (no pace).
export function daysToGoal(interested: number, goal: number, recent: number, paceDays: number): number | null {
  if (interested >= goal || recent <= 0 || paceDays <= 0) return null
  return Math.ceil(((goal - interested) * paceDays) / recent)
}

// The one line under each product in the race.
export function paceText(row: { interested: number; goal: number; recent: number }, paceDays: number): string {
  if (row.interested >= row.goal) return 'Goal reached. Time to make the first batch.'
  if (row.recent === 0) return `Nobody signed up in the last ${countOf(paceDays, 'day')}.`
  const days = daysToGoal(row.interested, row.goal, row.recent, paceDays)
  return `+${row.recent} in the last ${countOf(paceDays, 'day')} · about ${countOf(days ?? 0, 'day')} to the goal at this pace`
}

// The form rows of "Start a batch": one per active variant, price and
// pieces as typed text (the inputs), starting from today's expected price.
export type BatchRow = { variantId: number; label: string; sku: string; price: string; pieces: string }

// Whole pieces only, 0 to 100000; '' counts as 0. null = not a number.
export function parsePieces(text: string): number | null {
  const s = text.trim()
  if (s === '') return 0
  if (!/^\d{1,6}$/.test(s)) return null
  const n = Number(s)
  return n <= 100_000 ? n : null
}

export function activeVariants(variants: AdminVariant[]): AdminVariant[] {
  return variants.filter((v) => v.isActive)
}

// The request body, or a reason it cannot be sent yet.
export function batchLines(rows: BatchRow[]): { lines: BatchLine[]; pieces: number } | { problem: string } {
  if (rows.length === 0) return { problem: 'This product has no active option. Add one on its product page first.' }
  const lines: BatchLine[] = []
  let pieces = 0
  for (const r of rows) {
    const pricePaisa = parseTaka(r.price)
    if (pricePaisa === null) return { problem: `Enter a price for ${r.label}, like 1600 or 599.50.` }
    const n = parsePieces(r.pieces)
    if (n === null) return { problem: `Enter how many pieces of ${r.label} were made (a whole number).` }
    lines.push({ variantId: r.variantId, pricePaisa, pieces: n })
    pieces += n
  }
  if (pieces === 0) return { problem: 'Enter how many pieces were made.' }
  return { lines, pieces }
}

// A district filter chip's name.
export function districtName(district: string): string {
  return district === '' ? 'Not given' : district
}
