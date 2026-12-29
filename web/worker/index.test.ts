import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import worker from './index.ts'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

const env = {
  ASSETS: { fetch: async () => new Response('the website') },
  API_ORIGIN: 'https://api.example',
  PROXY_SECRET: 'the-secret',
}

test('a website path is served from the assets, never the API', async () => {
  globalThis.fetch = async () => assert.fail('the API must not be called')
  const res = await worker.fetch(new Request('https://shop.example/product/x'), env)
  assert.equal(await res.text(), 'the website')
})

test('/api keeps its path and query, and a visitor cannot fake the proxy headers', async () => {
  let seen: Request | undefined
  globalThis.fetch = async (input, init) => {
    seen = new Request(input, init)
    return new Response('{}')
  }
  const request = new Request('https://shop.example/api/products?q=hoodie', {
    headers: { 'CF-Connecting-IP': '203.0.113.7', 'X-Drakon-Client-IP': '1.1.1.1', 'X-Drakon-Proxy-Secret': 'guess' },
  })
  await worker.fetch(request, env)
  assert.equal(seen?.url, 'https://api.example/api/products?q=hoodie')
  assert.equal(seen?.headers.get('X-Drakon-Client-IP'), '203.0.113.7')
  assert.equal(seen?.headers.get('X-Drakon-Proxy-Secret'), 'the-secret')
})

test('when the API cannot be reached the answer is the API error shape', async () => {
  globalThis.fetch = async () => {
    throw new TypeError('connection refused')
  }
  const res = await worker.fetch(new Request('https://shop.example/api/products'), env)
  assert.equal(res.status, 502)
  const body = (await res.json()) as { error: { code: string; message: string } }
  assert.equal(body.error.code, 'API_UNREACHABLE')
  assert.ok(body.error.message.length > 0)
})

test('a POST keeps its body and cookie, and Set-Cookie comes back to the browser', async () => {
  let sent: { method?: string; body?: string; cookie?: string | null; redirect?: string } = {}
  globalThis.fetch = async (_input, init) => {
    sent = {
      method: init?.method,
      body: await new Response(init?.body).text(),
      cookie: new Headers(init?.headers).get('Cookie'),
      redirect: init?.redirect,
    }
    return new Response('{}', { headers: { 'Set-Cookie': 'drakon_admin=abc; HttpOnly; Secure; Path=/' } })
  }
  const request = new Request('https://shop.example/api/admin/login', {
    method: 'POST',
    headers: { Cookie: 'drakon_admin=old', 'Content-Type': 'application/json' },
    body: '{"email":"owner@example.com"}',
  })
  const res = await worker.fetch(request, env)
  assert.deepEqual(sent, { method: 'POST', body: '{"email":"owner@example.com"}', cookie: 'drakon_admin=old', redirect: 'manual' })
  assert.equal(res.headers.get('Set-Cookie'), 'drakon_admin=abc; HttpOnly; Secure; Path=/')
})

test('without the secret set, a visitor still cannot pass fake proxy headers', async () => {
  let headers = new Headers()
  globalThis.fetch = async (_input, init) => {
    headers = new Headers(init?.headers)
    return new Response('{}')
  }
  const fake = { 'X-Drakon-Client-IP': '1.1.1.1', 'X-Drakon-Proxy-Secret': 'guess' }
  const noSecret = { ASSETS: env.ASSETS, API_ORIGIN: env.API_ORIGIN }
  await worker.fetch(new Request('https://shop.example/api/orders/track', { headers: { ...fake, 'CF-Connecting-IP': '203.0.113.7' } }), noSecret)
  assert.equal(headers.get('X-Drakon-Client-IP'), null)
  assert.equal(headers.get('X-Drakon-Proxy-Secret'), null)
  assert.equal(headers.get('X-Forwarded-For'), '203.0.113.7')
  // No CF-Connecting-IP (not through Cloudflare): nothing is passed on either.
  await worker.fetch(new Request('https://shop.example/api/orders/track', { headers: fake }), env)
  assert.equal(headers.get('X-Drakon-Client-IP'), null)
  assert.equal(headers.get('X-Drakon-Proxy-Secret'), null)
})

test('only /api/ goes to the API: /api itself and /apiary are website paths', async () => {
  globalThis.fetch = async () => assert.fail('the API must not be called')
  for (const path of ['/api', '/apiary', '/product/api']) {
    const res = await worker.fetch(new Request('https://shop.example' + path), env)
    assert.equal(await res.text(), 'the website', path)
  }
})

test('a broken product address shows the website, not an error', async () => {
  globalThis.fetch = async () => assert.fail('the API must not be called')
  const res = await worker.fetch(new Request('https://shop.example/product/%E0%A4%A'), env)
  assert.equal(await res.text(), 'the website')
})

test('a missing build file is a 404 that nobody remembers, never index.html', async () => {
  const answer = (type: string) => ({
    ...env,
    ASSETS: { fetch: async () => new Response('x', { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable' } }) },
  })
  const request = new Request('https://shop.example/assets/engine-old.js')
  const missing = await worker.fetch(request, answer('text/html; charset=utf-8'))
  assert.equal(missing.status, 404)
  assert.equal(missing.headers.get('Cache-Control'), 'no-store')
  const real = await worker.fetch(request, answer('text/javascript'))
  assert.equal(real.status, 200)
  assert.match(real.headers.get('Cache-Control') ?? '', /immutable/)
})
