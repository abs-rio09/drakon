import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deviceOf, handleEvent, isBot, toDataPoint, type DataPoint } from './events.ts'
import worker from './index.ts'

const phone = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'
const view = { t: 'view', path: '/product/flame', ref: 'google.com', src: 'whatsapp-family', s: 'abcd1234-ef', nd: 1, rv: 0 }

function sink() {
  const points: DataPoint[] = []
  return { points, writeDataPoint: (p: DataPoint) => void points.push(p) }
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request('https://shop.example/api/e', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { Origin: 'https://shop.example', 'User-Agent': phone, 'Content-Type': 'application/json', ...headers },
  })
}

test('a good view event is stored with place and device, never the IP', async () => {
  const s = sink()
  const res = await handleEvent(post(view, { 'CF-Connecting-IP': '203.0.113.7' }), s, { country: 'BD', city: 'Dhaka' })
  assert.equal(res.status, 204)
  assert.deepEqual(s.points, [
    {
      indexes: ['view'],
      blobs: ['view', '/product/flame', 'google.com', 'whatsapp-family', 'phone', 'BD', 'Dhaka', 'abcd1234-ef'],
      doubles: [0, 0, 1, 0],
    },
  ])
  assert.ok(!JSON.stringify(s.points).includes('203.0.113.7'))
})

test('a time event keeps visible ms and scroll, capped', () => {
  const p = toDataPoint({ t: 'time', path: '/', s: 'abcd1234', ms: 99_999_999, sc: 140 }, 'desktop', {})
  assert.deepEqual(p?.doubles, [30 * 60 * 1000, 100, 0, 0])
  assert.equal(toDataPoint({ t: 'time', path: '/', s: 'abcd1234', ms: 100, sc: 5 }, 'desktop', {}), null) // too short
})

test('a speed event keeps LCP, layout shift and the connection, and marks a good LCP', () => {
  const fast = toDataPoint({ t: 'speed', path: '/', s: 'abcd1234', lcp: 1800, cls: 40, net: '4g' }, 'phone', { country: 'BD', city: 'Dhaka' })
  assert.deepEqual(fast, {
    indexes: ['speed'],
    blobs: ['speed', '/', '', '', 'phone', 'BD', 'Dhaka', 'abcd1234', '4g'],
    doubles: [1800, 40, 0, 1],
  })
  const slow = toDataPoint({ t: 'speed', path: '/', s: 'abcd1234', lcp: 999_999, cls: 0, net: '' }, 'phone', {})
  assert.deepEqual(slow?.doubles, [60_000, 0, 0, 0]) // capped, not good
  for (const bad of [
    { t: 'speed', path: '/', s: 'abcd1234', lcp: 0, cls: 0, net: '4g' }, // nothing measured
    { t: 'speed', path: '/', s: 'abcd1234', lcp: 900, cls: 0, net: '5g' }, // not a browser value
    { t: 'speed', path: '/', s: 'abcd1234', lcp: -1, cls: 0, net: '4g' },
  ]) {
    assert.equal(toDataPoint(bad, 'phone', {}), null, JSON.stringify(bad))
  }
})

test('share and heart events keep how it was shared and which share brought the heart', () => {
  const path = '/product/glow-panda'
  assert.deepEqual(toDataPoint({ t: 'share', path, s: 'abcd1234', via: 'wa' }, 'phone', { country: 'BD', city: 'Dhaka' }), {
    indexes: ['share'],
    blobs: ['share', path, '', 'wa', 'phone', 'BD', 'Dhaka', 'abcd1234'],
    doubles: [0, 0, 0, 0],
  })
  assert.deepEqual(toDataPoint({ t: 'heart', path, s: 'abcd1234', ref: '', src: 'share-wa' }, 'phone', {})?.blobs.slice(0, 4), [
    'heart',
    path,
    '',
    'share-wa',
  ])
  assert.deepEqual(toDataPoint({ t: 'heart', path, s: 'abcd1234', ref: 'google.com', src: '' }, 'phone', {})?.blobs.slice(2, 4), [
    'google.com',
    '',
  ])
  for (const bad of [
    { t: 'share', path, s: 'abcd1234', via: 'mail' }, // not a share button
    { t: 'share', path: '/', s: 'abcd1234', via: 'wa' }, // only product pages
    { t: 'heart', path, s: 'abcd1234', ref: 'Bad Host', src: '' },
    { t: 'heart', path: '/', s: 'abcd1234', ref: '', src: '' }, // only product pages
    { t: 'heart', path, s: 'abcd1234', src: '' },
  ]) {
    assert.equal(toDataPoint(bad, 'phone', {}), null, JSON.stringify(bad))
  }
})

test('bad events are dropped, nothing is written', async () => {
  const bad: unknown[] = [
    { ...view, path: '/admin/orders' },
    { ...view, path: 'https://evil.example/' },
    { ...view, path: '/search?q=secret' },
    { ...view, s: 'x' },
    { ...view, ref: 'Has Spaces' },
    { ...view, nd: 2 },
    { ...view, t: 'purchase' },
    null,
  ]
  for (const b of bad) assert.equal(toDataPoint(b, 'phone', {}), null, JSON.stringify(b))
  const s = sink()
  await handleEvent(post('{not json'), s, {})
  await handleEvent(post({ ...view, junk: 'x'.repeat(3000) }), s, {})
  assert.equal(s.points.length, 0)
})

test('another site, a bot or a GET cannot add events', async () => {
  const s = sink()
  await handleEvent(post(view, { Origin: 'https://evil.example' }), s, {})
  await handleEvent(post(view, { 'User-Agent': 'Googlebot/2.1' }), s, {})
  await handleEvent(post(view, { 'User-Agent': 'WhatsApp/2.24' }), s, {})
  assert.equal(s.points.length, 0)
  const get = await handleEvent(new Request('https://shop.example/api/e'), s, {})
  assert.equal(get.status, 405)
})

test('device and bot detection', () => {
  assert.equal(deviceOf(phone), 'phone')
  assert.equal(deviceOf('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'), 'tablet')
  assert.equal(deviceOf('Mozilla/5.0 (X11; Ubuntu; Linux x86_64) Firefox/133.0'), 'desktop')
  assert.equal(isBot(''), true)
  assert.equal(isBot(phone), false)
})

test('the Worker answers /api/e itself and never calls the Go API', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => assert.fail('the API must not be called')
  try {
    const s = sink()
    const env = { ASSETS: { fetch: async () => new Response('site') }, API_ORIGIN: 'https://api.example', EVENTS: s }
    const res = await worker.fetch(post(view), env)
    assert.equal(res.status, 204)
    assert.equal(s.points.length, 1)
    // Without the dataset (local dev) the event is accepted and dropped.
    const res2 = await worker.fetch(post(view), { ...env, EVENTS: undefined })
    assert.equal(res2.status, 204)
  } finally {
    globalThis.fetch = realFetch
  }
})
