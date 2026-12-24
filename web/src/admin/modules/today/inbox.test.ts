import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Today } from '../../core/types'
import { inboxItems } from './inbox.ts'

const money = { orders: 0, totalPaisa: 0 }
function today(change: Partial<Today> & { counts?: Partial<Today['numbers']['counts']> } = {}): Today {
  const { counts, ...rest } = change
  return {
    numbers: {
      counts: { PENDING: 0, CONFIRMED: 0, SHIPPED: 0, DELIVERED: 0, CANCELLED: 0, ...counts },
      placedToday: money,
      deliveredToday: money,
      deliveredLast7Days: money,
      currency: 'BDT',
    },
    firstCancelsAt: null,
    codConfirmHours: 48,
    goalsReached: [],
    comingSoon: 0,
    lowStock: { threshold: 5, variants: [] },
    ...rest,
  }
}
const variant = (stock: number) => ({ variantId: stock, productId: 1, productName: 'Deck', label: 'M', name: 'M', sku: 'D-M', stock, isLimited: false })

test('a quiet day has no lines', () => {
  assert.deepEqual(inboxItems(today()), [])
})

test('hot lines come first, in a fixed order', () => {
  const now = Date.parse('2026-12-13T10:00:00Z')
  const items = inboxItems(
    today({
      counts: { PENDING: 2, CONFIRMED: 1 },
      firstCancelsAt: '2026-12-13T19:00:00Z',
      goalsReached: [{ id: 3, name: 'Metal keyring', interested: 104, goal: 100 }],
      comingSoon: 3,
      lowStock: { threshold: 5, variants: [variant(0), variant(2), variant(4)] },
    }),
    now,
  )
  assert.deepEqual(
    items.map((i) => [i.hot, i.title]),
    [
      [true, '2 orders to call'],
      [true, 'Metal keyring reached its goal'],
      [true, '1 option with none left'],
      [false, '1 order to pack and ship'],
      [false, '2 options running low'],
      [false, '2 products still collecting interest'],
    ],
  )
  assert.equal(items[0].detail, 'The oldest one: 9h left to call.')
  assert.equal(items[1].to, '/admin/launch/3')
})

test('words count right for 1', () => {
  const items = inboxItems(today({ counts: { PENDING: 1 }, lowStock: { threshold: 1, variants: [variant(1)] }, comingSoon: 1 }))
  assert.deepEqual(
    items.map((i) => i.title),
    ['1 order to call', '1 option running low', '1 product still collecting interest'],
  )
  assert.equal(items[0].detail, 'Unconfirmed orders cancel after 48 hours.')
  assert.equal(items[1].detail, '1 piece or fewer left.')
})

test('interest milestones join the list, without repeating a reached goal', () => {
  const now = Date.parse('2026-12-13T10:00:00Z')
  const m = (productId: number, percent: number) => ({
    productId, name: `P${productId}`, slug: `p${productId}`, goal: 100, percent, interested: percent + 1, reachedAt: '2026-12-13T07:00:00Z',
  })
  const items = inboxItems(
    today({ goalsReached: [{ id: 1, name: 'P1', interested: 101, goal: 100 }], comingSoon: 2, milestones: [m(1, 100), m(2, 50)] }),
    now,
  )
  assert.deepEqual(
    items.map((i) => [i.title, i.detail]),
    [
      ['P1 reached its goal', '101 of 100 interested. Time to make the first batch.'],
      ['1 product still collecting interest', 'See which one is closest to its goal.'],
      ['P2 is halfway to its goal', '51 of 100 interested · 3 hours ago'],
    ],
  )
})

test('waiting reviews ask for an answer', () => {
  assert.deepEqual(
    inboxItems(today({ reviewsWaiting: 1 })).map((i) => [i.hot, i.title, i.to]),
    [[true, '1 review to approve', '/admin/reviews']],
  )
  assert.deepEqual(inboxItems(today({ reviewsWaiting: 0 })), [])
})
