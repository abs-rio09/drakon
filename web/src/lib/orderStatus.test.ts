import assert from 'node:assert/strict'
import { test } from 'node:test'
import { returnWindowOpen, totalLabel } from './orderStatus.ts'

test('the amount label follows the order status', () => {
  assert.equal(totalLabel('PENDING'), 'Pay on delivery')
  assert.equal(totalLabel('SHIPPED'), 'Pay on delivery')
  assert.equal(totalLabel('DELIVERED'), 'Paid on delivery')
  assert.equal(totalLabel('CANCELLED'), 'Order total')
})

test('the return window is open only before its last moment', () => {
  const now = new Date('2026-11-01T12:00:00Z')
  assert.equal(returnWindowOpen(null, now), false)
  assert.equal(returnWindowOpen('2026-11-01T12:00:01Z', now), true)
  assert.equal(returnWindowOpen('2026-11-01T12:00:00Z', now), false)
  assert.equal(returnWindowOpen('2026-10-31T12:00:00Z', now), false)
})
