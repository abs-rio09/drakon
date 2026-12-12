// The browser side of the visitor counter. Sends one "view" event when a
// page opens and one "time" event with the visible time and scroll depth
// when the visitor leaves it, hides the tab or closes it.
// The rules for what may be sent live in lib/analytics.ts (tested there).

import {
  cleanPath,
  cleanSrc,
  dayFlags,
  dhakaDay,
  isTracked,
  referrerHost,
  scrollPercent,
  sessionId,
  trackingAllowed,
  VisibleTimer,
  type AnalyticsEvent,
  type KeyStore,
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
      flush()
      current.timer.pause(Date.now())
    } else {
      current.timer.resume(Date.now())
    }
  })
  window.addEventListener('pagehide', flush)
}

// Call on every route change with the new location.
export function pageChanged(pathname: string, search: string): void {
  if (import.meta.env.DEV || !trackingAllowed(navigator as Navigator & { globalPrivacyControl?: boolean })) return
  if (!started) start()
  flush()
  current = null
  if (!isTracked(pathname)) return
  const path = cleanPath(pathname)
  const now = Date.now()
  const first = !referrerSent
  referrerSent = true
  send({
    t: 'view',
    path,
    // The referrer only belongs to the first page of the visit; later pages
    // were reached by clicking inside the shop.
    ref: first ? referrerHost(document.referrer, location.hostname) : '',
    src: cleanSrc(search),
    s: sessionId(tab, now, random),
    ...dayFlags(local, dhakaDay(new Date(now))),
  })
  current = { path, timer: new VisibleTimer(now, document.visibilityState !== 'hidden'), scroll: 0 }
}
