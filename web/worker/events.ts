// POST /api/e: the visitor counter (automation plan, "Marketing analytics").
// The page sends small JSON events (src/lib/analytics.ts). This file checks
// each one and writes it to Workers Analytics Engine. It never reaches the
// Go API or the Neon database, so counting visitors costs no database time.
//
// Stored per event (Analytics Engine columns):
//   index1  event type ("view" / "time")
//   blob1   event type      blob2 path        blob3 referrer site
//   blob4   ?src= tag       blob5 device      blob6 country
//   blob7   city            blob8 session id (random, per browser tab)
//   double1 visible ms      double2 scroll %  double3 first today (0/1)
//   double4 came on an earlier day (0/1)
// "speed" events (the first page of a visit, measured on the visitor's device):
//   blob9 connection ('4g', '3g', '2g', 'slow-2g', '' = unknown)
//   double1 Largest Contentful Paint ms   double2 layout shift x 1000
//   double3 0                              double4 LCP was good (<= 2.5 s: 1/0)
// "share" events (a share button on a product page): blob4 how ('wa', 'apps', 'copy').
// "heart" events (a heart was filled): blob3 referrer site and blob4 ?src=
//   tag of the visit that brought this tab (e.g. 'share-wa' = a friend's share).
//   Both: doubles all 0; count them with SUM(_sample_interval).
// Never stored: IP address, cookies, user agent, names, query strings.

export interface DataPoint {
  blobs: string[]
  doubles: number[]
  indexes: string[]
}

export interface EventSink {
  writeDataPoint(point: DataPoint): void
}

// Where Cloudflare says the request came from (request.cf).
export interface Place {
  country?: string
  city?: string
}

export const maxBodyBytes = 2048
const maxMs = 30 * 60 * 1000
// Google's line for a good Largest Contentful Paint.
export const goodLcpMs = 2500

// Crawlers and link-preview bots: never counted as visitors.
const botPattern =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|curl|wget|python|go-http|headless|lighthouse|pingdom|uptime/i

export function isBot(userAgent: string): boolean {
  return userAgent === '' || botPattern.test(userAgent)
}

export function deviceOf(userAgent: string): 'phone' | 'tablet' | 'desktop' {
  if (/ipad|tablet/i.test(userAgent)) return 'tablet'
  if (/mobi|android|iphone/i.test(userAgent)) return 'phone'
  return 'desktop'
}

const text = (v: unknown, max: number, pattern: RegExp): string | null =>
  typeof v === 'string' && v.length <= max && pattern.test(v) ? v : null

const path = (v: unknown) => {
  const p = text(v, 120, /^\/[A-Za-z0-9/_:.-]*$/)
  return p !== null && !p.startsWith('/admin') ? p : null
}
const tag = (v: unknown, max: number) => text(v, max, /^[a-z0-9_.-]*$/)
const session = (v: unknown) => text(v, 36, /^[A-Za-z0-9-]{8,36}$/)
const flag = (v: unknown): number | null => (v === 0 || v === 1 ? v : null)
const whole = (v: unknown, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), max) : null

// One checked event as an Analytics Engine data point, or null when any
// field is missing or not the expected shape (then nothing is written).
export function toDataPoint(body: unknown, device: string, place: Place): DataPoint | null {
  if (typeof body !== 'object' || body === null) return null
  const e = body as Record<string, unknown>
  const p = path(e.path)
  const s = session(e.s)
  if (p === null || s === null) return null
  const country = (place.country ?? '').slice(0, 2)
  const city = (place.city ?? '').slice(0, 60)

  if (e.t === 'view') {
    const ref = tag(e.ref, 60)
    const src = tag(e.src, 40)
    const nd = flag(e.nd)
    const rv = flag(e.rv)
    if (ref === null || src === null || nd === null || rv === null) return null
    return { indexes: ['view'], blobs: ['view', p, ref, src, device, country, city, s], doubles: [0, 0, nd, rv] }
  }
  if (e.t === 'time') {
    const ms = whole(e.ms, maxMs)
    const sc = whole(e.sc, 100)
    if (ms === null || sc === null || ms < 500) return null
    return { indexes: ['time'], blobs: ['time', p, '', '', device, country, city, s], doubles: [ms, sc, 0, 0] }
  }
  if (e.t === 'speed') {
    const lcp = whole(e.lcp, 60_000)
    const cls = whole(e.cls, 10_000)
    const net = text(e.net, 7, /^(slow-2g|2g|3g|4g|)$/)
    if (lcp === null || cls === null || net === null || lcp === 0) return null
    return {
      indexes: ['speed'],
      blobs: ['speed', p, '', '', device, country, city, s, net],
      doubles: [lcp, cls, 0, lcp <= goodLcpMs ? 1 : 0],
    }
  }
  if (e.t === 'share') {
    const via = text(e.via, 4, /^(wa|apps|copy)$/)
    if (via === null || !p.startsWith('/product/')) return null
    return { indexes: ['share'], blobs: ['share', p, '', via, device, country, city, s], doubles: [0, 0, 0, 0] }
  }
  if (e.t === 'heart') {
    const ref = tag(e.ref, 60)
    const src = tag(e.src, 40)
    if (ref === null || src === null || !p.startsWith('/product/')) return null
    return { indexes: ['heart'], blobs: ['heart', p, ref, src, device, country, city, s], doubles: [0, 0, 0, 0] }
  }
  return null
}

// Only the shop's own pages may send events: the browser sets Origin and
// Sec-Fetch-Site itself, a script on another site cannot fake them.
export function fromOwnSite(request: Request): boolean {
  const own = new URL(request.url).origin
  const origin = request.headers.get('Origin')
  if (origin !== null) return origin === own
  return request.headers.get('Sec-Fetch-Site') === 'same-origin'
}

// The whole endpoint. Always answers 204 with no body, so a bad request
// learns nothing; only good events from real browsers on this site are kept.
export async function handleEvent(request: Request, sink: EventSink | undefined, place: Place): Promise<Response> {
  const done = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  if (!sink || !fromOwnSite(request)) return done()
  const ua = request.headers.get('User-Agent') ?? ''
  if (isBot(ua)) return done()
  const length = Number(request.headers.get('Content-Length') ?? '0')
  if (length > maxBodyBytes) return done()
  let body: unknown
  try {
    const raw = await request.text()
    if (raw.length > maxBodyBytes) return done()
    body = JSON.parse(raw)
  } catch {
    return done()
  }
  const point = toDataPoint(body, deviceOf(ua), place)
  if (point) sink.writeDataPoint(point)
  return done()
}
