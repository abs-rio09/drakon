import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { findRecentOrder, hasNews, isNews, loadRecentNews, newsCheckEveryMs, saveRecentNews, loadRecentOrders, markOrderSeen, rememberOrder } from './recentOrders.ts'

// A tiny stand-in for the browser's localStorage.
let store: Map<string, string>
beforeEach(() => {
  store = new Map()
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  }
  Object.defineProperty(globalThis, 'window', { value: { localStorage }, configurable: true })
})

const order = (n: number) => ({ orderNumber: `DRK-AAAAA${n}`, token: `token-${n}`, placedAt: '2026-11-01T00:00:00Z' })

test('the newest order comes first, and placing it again does not repeat it', () => {
  rememberOrder(order(2))
  rememberOrder(order(3))
  rememberOrder(order(2))
  assert.deepEqual(loadRecentOrders().map((o) => o.orderNumber), ['DRK-AAAAA2', 'DRK-AAAAA3'])
})

test('only the last 10 orders are kept', () => {
  for (let n = 0; n < 12; n++) rememberOrder({ ...order(n), orderNumber: `DRK-${n}` })
  const saved = loadRecentOrders()
  assert.equal(saved.length, 10)
  assert.equal(saved[0].orderNumber, 'DRK-11')
})

test('findRecentOrder ignores upper and lower case', () => {
  rememberOrder(order(2))
  assert.equal(findRecentOrder('drk-aaaaa2')?.token, 'token-2')
  assert.equal(findRecentOrder('DRK-NOPE'), undefined)
})

test('a status is news until the buyer has seen it', () => {
  rememberOrder(order(2))
  const saved = () => loadRecentOrders()[0]
  assert.equal(isNews(saved(), undefined), false)
  assert.equal(isNews(saved(), 'PENDING'), false)
  assert.equal(isNews(saved(), 'SHIPPED'), true)
  markOrderSeen('DRK-AAAAA2', 'SHIPPED')
  assert.equal(isNews(saved(), 'SHIPPED'), false)
  assert.equal(isNews(saved(), 'DELIVERED'), true)
})

test('marking an order this browser never placed saves nothing', () => {
  rememberOrder(order(2))
  markOrderSeen('DRK-OTHER1', 'SHIPPED')
  assert.deepEqual(loadRecentOrders(), [order(2)])
})

test('broken saved data is ignored, never a crash', () => {
  store.set('drakon.orders.v1', 'not json')
  assert.deepEqual(loadRecentOrders(), [])
  store.set('drakon.orders.v1', JSON.stringify([{ orderNumber: 1 }, order(2)]))
  assert.deepEqual(loadRecentOrders(), [order(2)])
})

test('hasNews: true only when a saved order changed since it was seen', () => {
  const recent = [
    { orderNumber: 'DRK-AAAAAA', token: 't1', placedAt: '2026-11-01T10:00:00Z' }, // seen as placed (PENDING)
    { orderNumber: 'DRK-BBBBBB', token: 't2', placedAt: '2026-11-01T10:00:00Z', seenStatus: 'SHIPPED' as const },
  ]
  assert.equal(hasNews(recent, [{ orderNumber: 'DRK-AAAAAA', status: 'PENDING' }, { orderNumber: 'DRK-BBBBBB', status: 'SHIPPED' }]), false)
  assert.equal(hasNews(recent, [{ orderNumber: 'DRK-AAAAAA', status: 'CONFIRMED' }]), true)
  assert.equal(hasNews(recent, [{ orderNumber: 'DRK-BBBBBB', status: 'DELIVERED' }]), true)
  // An order the server sends that this browser does not know: no news.
  assert.equal(hasNews(recent, [{ orderNumber: 'DRK-CCCCCC', status: 'DELIVERED' }]), false)
  assert.equal(hasNews([], []), false)
})

test('the header news check reuses its answer for 10 minutes', () => {
  const rows = [{ orderNumber: 'DRK-AAAAAA', status: 'SHIPPED' as const }]
  const now = 1_000_000
  assert.equal(loadRecentNews(now), undefined) // nothing saved yet
  saveRecentNews(rows, now)
  assert.deepEqual(loadRecentNews(now + 60_000), rows)
  assert.equal(loadRecentNews(now + newsCheckEveryMs), undefined) // old: ask again
  assert.equal(loadRecentNews(now - 1), undefined) // clock went back: ask again
})
