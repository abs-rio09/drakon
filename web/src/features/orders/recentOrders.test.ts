import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { findRecentOrder, loadRecentOrders, rememberOrder } from './recentOrders.ts'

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

test('broken saved data is ignored, never a crash', () => {
  store.set('drakon.orders.v1', 'not json')
  assert.deepEqual(loadRecentOrders(), [])
  store.set('drakon.orders.v1', JSON.stringify([{ orderNumber: 1 }, order(2)]))
  assert.deepEqual(loadRecentOrders(), [order(2)])
})
