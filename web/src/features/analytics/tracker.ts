// The browser side of the visitor counter. Sends one "view" event when a
// page opens and one "time" event with the visible time and scroll depth
// when the visitor leaves it, hides the tab or closes it.
// The rules for what may be sent live in lib/analytics.ts (tested there).

import {
  cleanNet,
  cleanPath,
  LayoutShifts,
  cleanSrc,
  dayFlags,
  dhakaDay,
  isTracked,
  nextArrival,
  readArrival,
  referrerHost,
  scrollPercent,
  sessionId,
  trackingAllowed,
  VisibleTimer,
  type AnalyticsEvent,
  type KeyStore,
  type ShareVia,
} from '../../lib/analytics'

const endpoint = '/api/e'

// localStorage / sessionStorage can be missing or throw (private mode,
// storage turned off). Then a store that forgets everything is used.
function safeStore(get: () => Storage): KeyStore {
  try {
    const s = get()
    s.setItem('drakon_probe', '1')
    s.removeItem('drakon_probe')
    return s
  } catch {
    const m = new Map<string, string>()
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }
  }
}

function send(event: AnalyticsEvent): void {
  const body = JSON.stringify(event)
  try {
    // sendBeacon still delivers while the page is closing.
    if (navigator.sendBeacon?.(endpoint, new Blob([body], { type: 'application/json' }))) return
  } catch {
    // fall through to fetch
  }
  fetch(endpoint, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(
    () => undefined,
  )
}

interface Current {
  path: string
  timer: VisibleTimer
  scroll: number
}

let current: Current | null = null
let started = false
let referrerSent = false
let local: KeyStore
let tab: KeyStore

const random = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))

function measureScroll(): void {
  if (!current) return
  const sc = scrollPercent(window.scrollY, window.innerHeight, document.documentElement.scrollHeight)
  if (sc > current.scroll) current.scroll = sc
}

// Reports the visible time of the current page so far.
function flush(): void {
  if (!current) return
  measureScroll()
  const ms = current.timer.take(Date.now())
  if (ms >= 500) send({ t: 'time', path: current.path, s: sessionId(tab, Date.now(), random), ms, sc: current.scroll })
}

// Speed of the first page of this visit, as the visitor really saw it
// (their phone, their connection). Only the first page: later pages open
// inside the app and have no "page load" to measure. Browsers that cannot
// measure it (older Safari) send nothing.
let speedSent = false
let speedPath = ''
let lcp = 0
const shifts = new LayoutShifts()

function watchSpeed(path: string): void {
  const types = typeof PerformanceObserver === 'undefined' ? [] : (PerformanceObserver.supportedEntryTypes ?? [])
  if (!types.includes('largest-contentful-paint')) {
    speedSent = true
    return
  }
  speedPath = path
  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries()
      const last = entries[entries.length - 1]
      if (last) lcp = last.startTime
    }).observe({ type: 'largest-contentful-paint', buffered: true })
    if (types.includes('layout-shift')) {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
          shifts.add(e.value, e.startTime, e.hadRecentInput)
        }
      }).observe({ type: 'layout-shift', buffered: true })
    }
  } catch {
    speedSent = true
  }
}

function sendSpeed(): void {
  if (speedSent || lcp <= 0) return
  speedSent = true
  const conn = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection
  send({
    t: 'speed',
    path: speedPath,
    s: sessionId(tab, Date.now(), random),
    lcp: Math.round(lcp),
    cls: Math.round(shifts.max * 1000),
    net: cleanNet(conn?.effectiveType),
  })
}

function start(): void {
  started = true
  local = safeStore(() => window.localStorage)
  tab = safeStore(() => window.sessionStorage)
  let ticking = false
  window.addEventListener(
    'scroll',
    () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(() => {
        ticking = false
        measureScroll()
      })
    },
    { passive: true },
  )
  document.addEventListener('visibilitychange', () => {
    if (!current) return
    if (document.visibilityState === 'hidden') {
      sendSpeed()
      flush()
      current.timer.pause(Date.now())
    } else {
      current.timer.resume(Date.now())
    }
  })
  window.addEventListener('pagehide', () => {
    sendSpeed()
    flush()
  })
}

// Call on every route change with the new location.
export function pageChanged(pathname: string, search: string): void {
  if (import.meta.env.DEV || !trackingAllowed(navigator as Navigator & { globalPrivacyControl?: boolean })) return
  const firstPage = !started
  if (!started) start()
  // Moving to another page ends the first page's measuring.
  if (!firstPage) sendSpeed()
  flush()
  current = null
  if (!isTracked(pathname)) return
  const path = cleanPath(pathname)
  const now = Date.now()
  const first = !referrerSent
  referrerSent = true
  // The referrer only belongs to the first page of the visit; later pages
  // were reached by clicking inside the shop.
  const ref = first ? referrerHost(document.referrer, location.hostname) : ''
  const src = cleanSrc(search)
  // Remember for this tab where the visit came from, so a heart filled
  // later (on any page of the visit) is credited to that site or share.
  tab.setItem(arrivalKey, JSON.stringify(nextArrival(readArrival(tab.getItem(arrivalKey)), { ref, src })))
  send({
    t: 'view',
    path,
    ref,
    src,
    s: sessionId(tab, now, random),
    ...dayFlags(local, dhakaDay(new Date(now))),
  })
  current = { path, timer: new VisibleTimer(now, document.visibilityState !== 'hidden'), scroll: 0 }
  if (firstPage) watchSpeed(path)
}

const arrivalKey = 'drakon_arrival'

// Counting is on (a real visit, not dev, not "do not track").
const counting = () => started && current !== null

// A share button was tapped on a product page.
export function trackShare(pathname: string, via: ShareVia): void {
  if (!counting()) return
  send({ t: 'share', path: cleanPath(pathname), s: sessionId(tab, Date.now(), random), via })
}

// A heart was filled (after the server said yes).
export function trackHeart(pathname: string): void {
  if (!counting()) return
  const from = readArrival(tab.getItem(arrivalKey)) ?? { ref: '', src: '' }
  send({ t: 'heart', path: cleanPath(pathname), s: sessionId(tab, Date.now(), random), ...from })
}
