// The DRAKON Worker: forwards /api/* to the Go API, serves everything else
// from the Vite build. This is not a backend, it only
// passes requests through (blueprint part 4, decision 1).
//
// Kept free of extra packages: the types below are all it needs.
//
// Added 2026-12-11 (website-only business, no social pages):
// - scheduled(): a cron (wrangler.jsonc "triggers") pings the API every
//   14 minutes, so Render's free server never falls asleep (it sleeps after
//   15 quiet minutes and then needs about a minute to wake up).
// - /product/<slug>, /sitemap.xml, /robots.txt: worker/seo.ts.
//
// Added 2026-12-12: POST /api/e, the cookie-free visitor counter
// (worker/events.ts). Answered here, never sent on to the Go API.

import { handleEvent, type EventSink, type Place } from './events.ts'
import { robotsTxt, sitemapXml, withProductMeta, type ProductMeta, type SitemapCategory, type SitemapProduct } from './seo.ts'

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  API_ORIGIN: string // https://drakon-api.onrender.com (wrangler.jsonc "vars")
  // Shared with the Go API (Render: PROXY_SECRET, TRUSTED_PROXY=cloudflare).
  // A Worker secret, never in wrangler.jsonc: npx wrangler secret put PROXY_SECRET
  PROXY_SECRET?: string
  // Workers Analytics Engine dataset (wrangler.jsonc "analytics_engine_datasets").
  // Missing in local dev: then events are accepted and dropped.
  EVENTS?: EventSink
}

// How long the Worker waits for the API when it only adds extras (product
// previews, the sitemap). Past this, the plain page is served at once.
const extrasTimeoutMs = 3000

async function apiJSON<T>(env: Env, path: string): Promise<T | undefined> {
  try {
    const res = await fetch(new URL(path, env.API_ORIGIN).toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(extrasTimeoutMs),
    })
    if (!res.ok) return undefined
    return (await res.json()) as T
  } catch {
    return undefined
  }
}

// The product's name in the address, or undefined when the address is broken
// (/product/%E0%A4%A). decodeURIComponent throws on those, and an error here
// would show the visitor a bare "500" instead of the website.
function slugOf(pathname: string): string | undefined {
  const match = pathname.match(/^\/product\/([^/]+)\/?$/)
  if (!match) return undefined
  try {
    return decodeURIComponent(match[1])
  } catch {
    return undefined
  }
}

// The product page with its own title, description and photo in <head>.
// Any problem (API asleep, unknown product): the normal page, unchanged.
async function productPage(request: Request, env: Env, slug: string): Promise<Response> {
  const page = await env.ASSETS.fetch(request)
  const type = page.headers.get('Content-Type') ?? ''
  if (!page.ok || !type.includes('text/html')) return page
  const data = await apiJSON<{ product?: ProductMeta }>(env, `/api/products/${encodeURIComponent(slug)}`)
  if (!data?.product) return page
  const html = withProductMeta(await page.text(), data.product, new URL(request.url).origin)
  const headers = new Headers(page.headers)
  headers.delete('Content-Length')
  headers.delete('ETag') // the body is not the stored file any more
  return new Response(html, { status: page.status, headers })
}

// A script or style of the build. When it does not exist, Cloudflare answers
// with index.html, and _headers lets the browser keep that for a year. It
// happens for a few seconds during every deploy: the visitor's page would
// stay blank, or stay without the 3D walk. An honest "not here" that nobody
// remembers lets the page try again (index.html and src/lib/newVersion.ts).
async function builtFile(request: Request, env: Env): Promise<Response> {
  const file = await env.ASSETS.fetch(request)
  if (!(file.headers.get('Content-Type') ?? '').includes('text/html')) return file
  return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}

async function sitemap(request: Request, env: Env): Promise<Response> {
  const [shop, soon, categories] = await Promise.all([
    apiJSON<{ products?: SitemapProduct[] }>(env, '/api/products?limit=100'),
    apiJSON<{ products?: SitemapProduct[] }>(env, '/api/products/coming-soon'),
    apiJSON<{ categories?: SitemapCategory[] }>(env, '/api/categories'),
  ])
  const products = [...(soon?.products ?? []), ...(shop?.products ?? [])]
  const xml = sitemapXml(new URL(request.url).origin, products, categories?.categories ?? [])
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (request.method === 'GET' || request.method === 'HEAD') {
      if (url.pathname === '/robots.txt') {
        return new Response(robotsTxt(url.origin), {
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
        })
      }
      if (url.pathname === '/sitemap.xml') return sitemap(request, env)
      const slug = slugOf(url.pathname)
      if (slug !== undefined) return productPage(request, env, slug)
    }
    if (url.pathname === '/api/e') {
      const place = (request as Request & { cf?: Place }).cf ?? {}
      return handleEvent(request, env.EVENTS, place)
    }
    if (url.pathname.startsWith('/assets/')) return builtFile(request, env)
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request) // the website itself
    }

    // Same path and query on the API server.
    const target = new URL(url.pathname + url.search, env.API_ORIGIN)
    const headers = new Headers(request.headers) // cookies and Origin go along unchanged
    headers.delete('host') // the API server's own host name is used
    // A visitor must not send these two themselves.
    headers.delete('X-Drakon-Client-IP')
    headers.delete('X-Drakon-Proxy-Secret')
    // The real visitor's IP, for the API's per-IP rate limits. Cloudflare
    // sets CF-Connecting-IP; a visitor cannot change it. The secret proves
    // to the API that this request came through this Worker.
    const ip = request.headers.get('CF-Connecting-IP')
    if (ip) {
      headers.set('X-Real-IP', ip)
      headers.set('X-Forwarded-For', ip)
      if (env.PROXY_SECRET) {
        headers.set('X-Drakon-Client-IP', ip)
        headers.set('X-Drakon-Proxy-Secret', env.PROXY_SECRET)
      }
    }
    headers.set('X-Forwarded-Proto', 'https')
    headers.set('X-Forwarded-Host', url.host)

    const hasBody = request.method !== 'GET' && request.method !== 'HEAD'
    try {
      const response = await fetch(target.toString(), {
        method: request.method,
        headers,
        body: hasBody ? request.body : undefined,
        redirect: 'manual', // pass redirects to the browser, do not follow them here
      })
      // The answer goes back as it is, Set-Cookie headers included.
      return response
    } catch {
      // The API could not be reached. Answer in the API's own error shape,
      // so the website shows a normal message with a Try again button.
      const error = {
        code: 'API_UNREACHABLE',
        message: 'The shop is not answering right now. Please try again in a moment.',
      }
      return Response.json({ error }, { status: 502, headers: { 'Cache-Control': 'no-store' } })
    }
  },

  // Cron trigger (wrangler.jsonc "triggers.crons"): keep the API awake.
  // /api/ping never touches the database, so Neon can still sleep.
  async scheduled(_controller: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil(
      fetch(new URL('/api/ping', env.API_ORIGIN).toString(), { signal: AbortSignal.timeout(90_000) }).catch(() => undefined),
    )
  },
}
