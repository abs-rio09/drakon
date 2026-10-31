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
