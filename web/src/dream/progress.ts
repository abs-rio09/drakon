import { worlds, type Suit } from './worlds.ts'

// What this browser remembers about the walk: the hidden embers it found and
// whether it reached the dream world. Kept in the browser only, never sent.

export type Progress = { found: Suit[]; finished: boolean }

const savedName = 'drakon.night'
const suits = worlds.map((w) => w.suit)
const empty: Progress = { found: [], finished: false }

// The saved text can be old, broken or edited by hand: keep only what makes sense.
export function readProgress(saved: string | null): Progress {
  if (!saved) return empty
  try {
    const raw: unknown = JSON.parse(saved)
    if (typeof raw !== 'object' || raw === null) return empty
    const { found, finished } = raw as { found?: unknown; finished?: unknown }
    return {
      found: Array.isArray(found) ? suits.filter((s) => found.includes(s)) : [],
      finished: finished === true,
    }
  } catch {
    return empty
  }
}

export function withEmber(progress: Progress, suit: Suit): Progress {
  if (progress.found.includes(suit)) return progress
  return { ...progress, found: suits.filter((s) => s === suit || progress.found.includes(s)) }
}

export const allFound = (progress: Progress) => progress.found.length === suits.length

export function loadProgress(): Progress {
  try {
    return readProgress(window.localStorage.getItem(savedName))
  } catch {
    return empty // storage turned off: the walk still works, it just forgets
  }
}

export function saveProgress(progress: Progress) {
  try {
    window.localStorage.setItem(savedName, JSON.stringify(progress))
  } catch {
    // storage turned off or full: nothing to do
  }
}
