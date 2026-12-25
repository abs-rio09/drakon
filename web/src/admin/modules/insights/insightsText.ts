// Words and numbers for the Insights page. Pure logic, tested with node --test.
import { countOf } from '../../../lib/text.ts'

// 83_000 ms -> "1 min 23 s"; under a minute -> "45 s"; 0 -> "0 s".
export function duration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const min = Math.floor(total / 60)
  const sec = total % 60
  if (min === 0) return `${sec} s`
  if (min >= 60) return `${Math.floor(min / 60)} h ${min % 60} min`
  return sec === 0 ? `${min} min` : `${min} min ${sec} s`
}

// This period against the one before: "+18%", "-5%", "same", or "new" when
// there was nothing before. Whole percent.
export function change(now: number, before: number): string {
  if (before === 0) return now === 0 ? 'same' : 'new'
  const pct = Math.round(((now - before) / before) * 100)
  if (pct === 0) return 'same'
  return pct > 0 ? `+${pct}%` : `${pct}%`
}

// Source keys from the API (internal/visits SourceOf) in plain words.
export function sourceLabel(key: string): string {
  const shared: Record<string, string> = { 'tag:share-wa': 'WhatsApp', 'tag:share-apps': 'phone share menu', 'tag:share-copy': 'copied link' }
  if (shared[key]) return `A visitor's share (${shared[key]})`
  if (key.startsWith('tag:')) return `Your link "${key.slice(4)}"`
  const names: Record<string, string> = {
    direct: 'Direct or app',
    google: 'Google',
    bing: 'Bing',
    whatsapp: 'WhatsApp',
    facebook: 'Facebook / Messenger',
    youtube: 'YouTube',
    x: 'X (Twitter)',
    telegram: 'Telegram',
  }
  return names[key] ?? key
}

// One step of the funnel as a share of the step before: "12%" or "" when
// the step before is too small to say anything (under 10) or unknown.
export function stepPct(n: number | null, of: number | null): string {
  if (n === null || of === null || of < 10) return ''
  const pct = (n / of) * 100
  return `${pct < 10 && pct > 0 ? pct.toFixed(1) : Math.round(pct)}%`
}

// Paths in plain words: "/" -> "Home", "/product/flame-set" -> "flame-set".
export function pageLabel(path: string): string {
  if (path === '/') return 'Home'
  if (path.startsWith('/product/')) return path.slice('/product/'.length)
  return path
}

// How wide a bar is, in percent of the biggest one (never 0 for a value > 0).
export function barWidth(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0
  return Math.max(2, Math.round((value / max) * 100))
}

// "Ready in about 7 days", "Goal reached", or no pace yet.
export function goalText(daysToGoal: number | null): string {
  if (daysToGoal === null) return 'No taps this week'
  if (daysToGoal === 0) return 'Goal reached'
  return `About ${countOf(daysToGoal, 'day')} to the goal`
}

// phone -> "Phone"; '' -> "Unknown".
export function deviceLabel(key: string): string {
  return key ? key[0].toUpperCase() + key.slice(1) : 'Unknown'
}

// The speed panel. Google's lines: the main picture within 2.5 s is good,
// over 4 s is poor; a layout shift up to 0.1 is good, over 0.25 poor.
export type SpeedVerdict = 'good' | 'ok' | 'poor'

export function lcpVerdict(ms: number): SpeedVerdict {
  if (ms <= 2500) return 'good'
  return ms <= 4000 ? 'ok' : 'poor'
}

export function shiftVerdict(shiftTimes1000: number): SpeedVerdict {
  if (shiftTimes1000 <= 100) return 'good'
  return shiftTimes1000 <= 250 ? 'ok' : 'poor'
}

export const verdictText: Record<SpeedVerdict, string> = { good: 'Fast', ok: 'Could be faster', poor: 'Slow' }

// 3120 -> "3.1 s"
export function seconds(ms: number): string {
  return `${(Math.round(ms / 100) / 10).toFixed(1)} s`
}
