// Visitor counting without cookies (automation plan, "Marketing analytics").
// Pure logic only: no React, no window. features/analytics/tracker.ts uses it
// in the browser; analytics.test.ts tests it with Node.
//
// What the shop learns, and what it never learns:
// - which page was opened, how long it was visible, how far it was scrolled
// - which site sent the visitor (only the site name, e.g. "google.com") or the
//   ?src= tag of a link the owner shared
// - whether this browser already visited today / on an earlier day. That is a
//   single date in localStorage, not an id, so two visits cannot be joined.
// - a random session id that lives in sessionStorage: it dies when the tab
//   closes and is never sent to another site
// Never: names, phones, IP addresses, cookies, order numbers, admin pages.

// The smallest part of Storage that the helpers need (localStorage,
// sessionStorage, or a Map-backed fake in tests).
export interface KeyStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface ViewEvent {
  t: 'view'
  path: string
  ref: string // referrer site, '' = typed in / bookmark / same site
  src: string // ?src= or ?utm_source= tag, '' = none
  s: string // session id
  nd: 0 | 1 // first page of this browser today (Bangladesh day)
  rv: 0 | 1 // this browser came on an earlier day too
}

export interface TimeEvent {
  t: 'time'
  path: string
  s: string
  ms: number // time the page was visible on screen
  sc: number // deepest scroll, 0 to 100 (%)
}

// How fast the first page of a visit showed, on the visitor's own device
// (sent once per page load, when the tab is first hidden or closed).
export interface SpeedEvent {
  t: 'speed'
  path: string
  s: string
  lcp: number // ms until the biggest picture or text block showed (Largest Contentful Paint)
  cls: number // how much the page jumped while loading (Cumulative Layout Shift) x 1000
  net: string // the browser's guess of the connection: 'slow-2g', '2g', '3g', '4g' or '' (unknown)
}

// A visitor tapped a share button on a product page (the share loop).
export interface ShareEvent {
  t: 'share'
  path: string
  s: string
  via: ShareVia
}

// A visitor filled a heart. ref and src are where this tab's visit came
// from (the last site or ?src= tag that brought it, '' = typed in), so the
// owner sees which sources and which friends' shares bring hearts. Which
// person shared is never known.
export interface HeartEvent {
  t: 'heart'
  path: string
  s: string
  ref: string
  src: string
}

export type AnalyticsEvent = ViewEvent | TimeEvent | SpeedEvent | ShareEvent | HeartEvent

// How a product was shared: WhatsApp, the phone's share menu, or a copied link.
export type ShareVia = 'wa' | 'apps' | 'copy'

// The ?src= tag a shared link carries, e.g. "share-wa".
export const shareTag = (via: ShareVia) => `share-${via}`

// True for a tag made by shareTag (what the share loop counts).
export const isShareTag = (src: string) => /^share-(wa|apps|copy)$/.test(src)

// Where this tab's visit came from, as the heart event sends it.
export type Arrival = { ref: string; src: string }

// The arrival to remember after a page view: a new site or tag replaces the
// old one (the last one that brought the visitor gets the credit); a page
// opened from inside the shop keeps the old one.
export function nextArrival(old: Arrival | null, seen: Arrival): Arrival {
  if (seen.ref !== '' || seen.src !== '') return seen
  return old ?? seen
}

export function readArrival(raw: string | null): Arrival | null {
  if (!raw) return null
  try {
    const a = JSON.parse(raw) as Partial<Arrival>
    return typeof a.ref === 'string' && typeof a.src === 'string' ? { ref: a.ref, src: a.src } : null
  } catch {
    return null
  }
}

// The shared link: the page address with only the share tag as its query.
export function shareUrl(pageUrl: string, via: ShareVia): string {
  const u = new URL(pageUrl)
  u.search = ''
  u.hash = ''
  u.searchParams.set('src', shareTag(via))
  return u.toString()
}

// Only the four names the browser uses; anything else is sent as unknown.
export function cleanNet(effectiveType: unknown): string {
  return typeof effectiveType === 'string' && /^(slow-2g|2g|3g|4g)$/.test(effectiveType) ? effectiveType : ''
}

// Layout shifts add up in "session windows" (Google's CLS rule): shifts less
// than 1 s apart, a window at most 5 s long; the page's CLS is the largest
// window. Shifts right after a tap or key press do not count.
export class LayoutShifts {
  private windowValue = 0
  private windowStart = 0
  private last = 0
  max = 0
  add(value: number, at: number, afterInput: boolean): void {
    if (afterInput) return
    if (this.windowValue > 0 && at - this.last < 1000 && at - this.windowStart < 5000) {
      this.windowValue += value
    } else {
      this.windowValue = value
      this.windowStart = at
    }
    this.last = at
    if (this.windowValue > this.max) this.max = this.windowValue
  }
}

export const sessionIdleMs = 30 * 60 * 1000 // 30 quiet minutes = a new session
export const maxChunkMs = 30 * 60 * 1000 // one time report never counts more than this

// Pages that are never counted: the admin is the owner, not a visitor.
export function isTracked(path: string): boolean {
  return !(path === '/admin' || path.startsWith('/admin/'))
}

// The path as it is stored. An order number is personal, so /order/DK-1042
// becomes /order/:number. Query strings never go in (they can hold search
// words or keys); trailing slashes are dropped so /shop and /shop/ count once.
export function cleanPath(path: string): string {
  let p = path.split(/[?#]/)[0] || '/'
  if (!p.startsWith('/')) p = '/' + p
  if (p.length > 1) p = p.replace(/\/+$/, '')
  if (/^\/order\/[^/]+$/.test(p)) return '/order/:number'
  return p.slice(0, 120)
}

// The ?src= tag of a shared link (or ?utm_source=), made safe: lowercase,
// letters, digits, - and _ only, at most 40 characters.
export function cleanSrc(search: string): string {
  const q = new URLSearchParams(search)
  const raw = q.get('src') ?? q.get('utm_source') ?? ''
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 40)
}

// Only the site name of the page that linked here, without "www.".
// '' when there is none or it is this site itself.
export function referrerHost(referrer: string, ownHost: string): string {
  if (!referrer) return ''
  let host: string
  try {
    host = new URL(referrer).hostname.toLowerCase()
  } catch {
    return ''
  }
  host = host.replace(/^www\./, '')
  if (host === ownHost.toLowerCase().replace(/^www\./, '')) return ''
  return host.slice(0, 60)
}

// The visitor asked not to be tracked (Global Privacy Control or the older
// Do Not Track switch): then nothing is sent at all.
export function trackingAllowed(nav: { doNotTrack?: string | null; globalPrivacyControl?: boolean }): boolean {
  return !(nav.globalPrivacyControl === true || nav.doNotTrack === '1')
}

// The calendar day in Bangladesh, e.g. "2026-12-12". A day starts at
// midnight in Dhaka, not in UTC, so the counts match the owner's day.
export function dhakaDay(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(now)
}

const sessionKey = 'drakon_session'

// The session id for this tab: kept while the visitor is active, new after
// 30 quiet minutes. `random` makes the id (crypto.randomUUID in the browser).
export function sessionId(store: KeyStore, now: number, random: () => string): string {
  let id = ''
  try {
    const saved = JSON.parse(store.getItem(sessionKey) ?? 'null') as { id?: unknown; last?: unknown } | null
    if (saved && typeof saved.id === 'string' && typeof saved.last === 'number' && now - saved.last < sessionIdleMs) {
      id = saved.id
    }
  } catch {
    // broken value: start a new session
  }
  if (!id) id = random().replace(/[^a-zA-Z0-9-]/g, '').slice(0, 36)
  store.setItem(sessionKey, JSON.stringify({ id, last: now }))
  return id
}

const dayKey = 'drakon_day'

// nd: first page of this browser today. rv: it was here on an earlier day.
// Only the date of the last visit is kept, nothing else.
export function dayFlags(store: KeyStore, today: string): { nd: 0 | 1; rv: 0 | 1 } {
  const last = store.getItem(dayKey)
  store.setItem(dayKey, today)
  if (last === today) return { nd: 0, rv: 0 }
  return { nd: 1, rv: last ? 1 : 0 }
}

// Counts how long a page is visible. pause() when the tab is hidden,
// resume() when it is back, take() reads and restarts the count.
export class VisibleTimer {
  private total = 0
  private since: number | null

  constructor(now: number, visible = true) {
    this.since = visible ? now : null
  }

  pause(now: number): void {
    if (this.since !== null) {
      this.total += Math.max(0, now - this.since)
      this.since = null
    }
  }

  resume(now: number): void {
    if (this.since === null) this.since = now
  }

  take(now: number): number {
    const running = this.since !== null
    this.pause(now)
    const ms = Math.min(this.total, maxChunkMs)
    this.total = 0
    if (running) this.since = now
    return Math.round(ms)
  }
}

// Deepest scroll as a whole percent of the page, 0 to 100. A page shorter
// than the screen counts as fully seen.
export function scrollPercent(scrollY: number, viewport: number, pageHeight: number): number {
  if (pageHeight <= viewport) return 100
  const p = ((scrollY + viewport) / pageHeight) * 100
  return Math.max(0, Math.min(100, Math.round(p)))
}
