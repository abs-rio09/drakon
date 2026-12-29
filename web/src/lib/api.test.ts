import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { ApiError, apiFetch, getProduct, getProducts, getShopFirstPage, newRequestKey, placeOrder, shopKey, shopPageSize, type OrderRequest } from './api.ts'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function answer(body: string, status = 200) {
  globalThis.fetch = async () => new Response(body, { status })
}

test('apiFetch returns the parsed JSON', async () => {
  answer('{"status":"ok"}')
  assert.deepEqual(await apiFetch('/api/health'), { status: 'ok' })
})

test('a 200 answer that is not JSON is an error, not empty data', async () => {
  // The free host can answer with its own HTML page while the server wakes up.
  answer('<!doctype html><title>Waking up</title>')
  await assert.rejects(apiFetch('/api/settings/public'), (err: ApiError) => err.code === 'UNAVAILABLE')
})

test('the API error shape keeps its code, message and fields', async () => {
  answer('{"error":{"code":"VALIDATION","message":"Fix it.","fields":{"phone":"Bad"}}}', 422)
  await assert.rejects(apiFetch('/api/orders'), (err: ApiError) => {
    assert.equal(err.status, 422)
    assert.equal(err.message, 'Fix it.')
    assert.deepEqual(err.fields, { phone: 'Bad' })
    return true
  })
})

test('an error answer that is not JSON becomes UNAVAILABLE', async () => {
  answer('<html>Bad gateway</html>', 502)
  await assert.rejects(apiFetch('/api/products'), (err: ApiError) => err.code === 'UNAVAILABLE' && err.status === 502)
})

test('no connection becomes NETWORK', async () => {
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch')
  }
  await assert.rejects(apiFetch('/api/products'), (err: ApiError) => err.code === 'NETWORK')
})

test('a connection lost in the middle of an answer becomes NETWORK too', async () => {
  globalThis.fetch = async () =>
    new Response(
      new ReadableStream({
        start(stream) {
          stream.enqueue(new TextEncoder().encode('{"products":['))
          stream.error(new TypeError('network error'))
        },
      }),
    )
  await assert.rejects(apiFetch('/api/products'), (err: ApiError) => err.code === 'NETWORK')
})

test('a cancelled request stays an AbortError (the cart re-prices often; no error is shown for it)', async () => {
  globalThis.fetch = async () => {
    throw new DOMException('The operation was aborted.', 'AbortError')
  }
  await assert.rejects(apiFetch('/api/checkout/quote'), (err: unknown) => err instanceof DOMException && err.name === 'AbortError')
})

test('a body is sent as JSON with its Content-Type; a GET sends neither', async () => {
  const seen: { url: string; init?: RequestInit }[] = []
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), init })
    return new Response('{}')
  }
  await apiFetch('/api/checkout/quote', { method: 'POST', body: { items: [{ variantId: 1, qty: 2 }] } })
  await apiFetch('/api/health')
  assert.equal(seen[0].init?.method, 'POST')
  assert.deepEqual(seen[0].init?.headers, { 'Content-Type': 'application/json' })
  assert.equal(seen[0].init?.body, '{"items":[{"variantId":1,"qty":2}]}')
  assert.equal(seen[1].init?.method, 'GET')
  assert.equal(seen[1].init?.headers, undefined)
  assert.equal(seen[1].init?.body, undefined)
})

test('an error body without a message becomes UNAVAILABLE, keeping the status', async () => {
  answer('{"error":{"code":"X"}}', 500)
  await assert.rejects(apiFetch('/api/products'), (err: ApiError) => err.code === 'UNAVAILABLE' && err.status === 500)
})

test('an empty 200 answer is null data, not an error', async () => {
  answer('')
  assert.equal(await apiFetch('/api/admin/logout'), null)
})

test('getProducts and getProduct build safe URLs', async () => {
  const urls: string[] = []
  globalThis.fetch = async (url) => {
    urls.push(String(url))
    return new Response('{"products":[],"product":{},"related":[]}')
  }
  await getProducts()
  await getProducts({ category: 'play cards', q: 'a&b=c', limit: 10, offset: 0 })
  await getProduct('../admin?x=1')
  assert.deepEqual(urls, [
    '/api/products',
    '/api/products?category=play+cards&q=a%26b%3Dc&limit=10&offset=0',
    '/api/products/..%2Fadmin%3Fx%3D1',
  ])
})

test('the shop page, home counts and archive share one first page (one key, one URL)', async () => {
  const urls: string[] = []
  globalThis.fetch = async (url) => {
    urls.push(String(url))
    return new Response('{"products":[],"total":0,"limit":100,"offset":0}')
  }
  assert.equal(shopKey(), 'shop:all')
  assert.equal(shopKey('clothes'), 'shop:clothes')
  await getShopFirstPage()
  await getShopFirstPage('clothes')
  assert.deepEqual(urls, [`/api/products?limit=${shopPageSize}`, `/api/products?category=clothes&limit=${shopPageSize}`])
})

test('placeOrder sends the request key, and every key is new', async (t) => {
  let sent: Record<string, string> = {}
  t.mock.method(globalThis, 'fetch', async (_path: string, init: { headers: Record<string, string> }) => {
    sent = init.headers
    return new Response('{}', { status: 201 })
  })
  const key = newRequestKey()
  assert.match(key, /^[0-9a-f]{32}$/)
  assert.notEqual(key, newRequestKey())
  await placeOrder({} as OrderRequest, key)
  assert.deepEqual(sent, { 'Content-Type': 'application/json', 'Idempotency-Key': key })
})
