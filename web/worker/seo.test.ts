import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import worker from './index.ts'
import { escapeHtml, productDescription, withProductMeta } from './seo.ts'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

const indexHtml =
  '<!doctype html><html><head><meta name="description" content="Old text." /><title>DRAKON</title></head><body><div id="root"></div></body></html>'

const env = {
  ASSETS: { fetch: async () => new Response(indexHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8', ETag: '"x"' } }) },
  API_ORIGIN: 'https://api.example',
}

const keyring = {
  slug: 'demo-keyring',
  name: 'Dragon "Flame" Keyring',
  kind: 'Keyring',
  summary: 'A metal keyring <with> a dragon.',
  status: 'COMING_SOON',
  images: [{ src: '/img/c-df-keyring.webp', alt: 'The keyring' }],
  variants: [{ pricePaisa: 35000 }, { pricePaisa: 0 }],
}

test('escapeHtml makes text safe inside an attribute', () => {
  assert.equal(escapeHtml(`a<b>"c"&'d'`), 'a&lt;b&gt;&quot;c&quot;&amp;&#39;d&#39;')
})

test('a coming-soon description asks for interest and shows no price', () => {
  const d = productDescription(keyring)
  assert.match(d, /Tap the heart/)
  assert.doesNotMatch(d, /৳/)
  assert.doesNotMatch(d, /Facebook/i)
})

test('product meta replaces the title and description, and escapes the text', () => {
  const html = withProductMeta(indexHtml, keyring, 'https://shop.example')
  assert.match(html, /<title>Dragon &quot;Flame&quot; Keyring \(coming soon\) \| DRAKON<\/title>/)
  assert.equal(html.match(/name="description"/g)?.length, 1)
  assert.doesNotMatch(html, /Old text/)
  assert.doesNotMatch(html, /<with>/)
  assert.match(html, /property="og:image" content="https:\/\/shop.example\/img\/c-df-keyring.webp"/)
  assert.match(html, /property="og:url" content="https:\/\/shop.example\/product\/demo-keyring"/)
  assert.doesNotMatch(html, /rel="canonical"/) // PageMeta adds the one canonical link
  assert.match(html, /<link rel="preload" as="image" href="\/img\/c-df-keyring.webp" fetchpriority="high" \/>/)
})

test('a product page gets its own preview tags', async () => {
  globalThis.fetch = async (input) => {
    assert.equal(String(input), 'https://api.example/api/products/demo-keyring')
    return Response.json({ product: keyring })
  }
  const res = await worker.fetch(new Request('https://shop.example/product/demo-keyring'), env)
  const html = await res.text()
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('ETag'), null)
  assert.match(html, /og:title/)
})

test('when the API is down the product page is the plain page, not an error', async () => {
  globalThis.fetch = async () => {
    throw new TypeError('connection refused')
  }
  const res = await worker.fetch(new Request('https://shop.example/product/demo-keyring'), env)
  assert.equal(res.status, 200)
  assert.equal(await res.text(), indexHtml)
})

test('robots.txt points to the sitemap on the same address', async () => {
  const res = await worker.fetch(new Request('https://shop.example/robots.txt'), env)
  const text = await res.text()
  assert.match(text, /Sitemap: https:\/\/shop.example\/sitemap.xml/)
  assert.match(text, /Disallow: \/admin/)
})

test('the sitemap lists pages, categories, coming-soon and shop products', async () => {
  globalThis.fetch = async (input) => {
    const url = String(input)
    if (url.endsWith('/api/products/coming-soon')) return Response.json({ products: [{ slug: 'demo-keyring' }] })
    if (url.includes('/api/products?')) return Response.json({ products: [{ slug: 'logo-tee' }] })
    if (url.endsWith('/api/categories')) return Response.json({ categories: [{ slug: 'playcards' }] })
    return new Response('', { status: 404 })
  }
  const res = await worker.fetch(new Request('https://shop.example/sitemap.xml'), env)
  const xml = await res.text()
  assert.match(res.headers.get('Content-Type') ?? '', /application\/xml/)
  for (const path of ['/', '/shop/playcards', '/product/demo-keyring', '/product/logo-tee']) {
    assert.ok(xml.includes(`<loc>https://shop.example${path}</loc>`), path)
  }
  assert.ok(!xml.includes('/admin'))
})

test('the cron pings the API without the database', async () => {
  let pinged = ''
  globalThis.fetch = async (input) => {
    pinged = String(input)
    return Response.json({ status: 'ok' })
  }
  const waits: Promise<unknown>[] = []
  await worker.scheduled({}, env, { waitUntil: (p) => waits.push(p) })
  await Promise.all(waits)
  assert.equal(pinged, 'https://api.example/api/ping')
})

test('dollar signs in a product name are plain text, not a command for replace()', () => {
  const html = withProductMeta(indexHtml, { ...keyring, name: "Big $& Deal $'", status: 'ACTIVE' }, 'https://shop.example')
  assert.match(html, /<title>Big \$&amp; Deal \$&#39; \| DRAKON<\/title>/)
  assert.equal(html.match(/<\/head>/g)?.length, 1)
})
