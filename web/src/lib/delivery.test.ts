import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deliveryText, deliveryWords, getZone, zoneCharge } from './delivery.ts'
import type { DeliveryInfo } from './types.ts'

const delivery: DeliveryInfo = {
  zones: [
    { code: 'INSIDE_DHAKA', name: 'Inside Dhaka', chargePaisa: 6000, freeOverPaisa: null, currency: 'BDT' },
    { code: 'OUTSIDE_DHAKA', name: 'Outside Dhaka', chargePaisa: 10000, freeOverPaisa: 500000, currency: 'BDT' },
  ],
  districts: [],
  freeDeliveryEnabled: false,
}

test('zoneCharge comes from the API data, never from code', () => {
  assert.equal(zoneCharge(delivery, 'INSIDE_DHAKA'), 6000)
  assert.equal(zoneCharge(delivery, 'OUTSIDE_DHAKA'), 10000)
  assert.equal(getZone(delivery, 'OUTSIDE_DHAKA')?.freeOverPaisa, 500000)
})

test('an unknown or missing zone gives undefined, so the page hides the line', () => {
  assert.equal(zoneCharge(delivery, 'MARS'), undefined)
  assert.equal(zoneCharge({ ...delivery, zones: [] }, 'INSIDE_DHAKA'), undefined)
})

test('deliveryWords: the two standard zones are named', () => {
  assert.deepEqual(deliveryWords(delivery), { kind: 'standard', insidePaisa: 6000, outsidePaisa: 10000 })
})

test('deliveryWords: a third zone turns the words into a range (so "outside" is never wrong)', () => {
  const three = { ...delivery, zones: [...delivery.zones, { code: 'CTG_CITY', name: 'Chattogram city', chargePaisa: 8000, freeOverPaisa: null, currency: 'BDT' }] }
  assert.deepEqual(deliveryWords(three), { kind: 'range', minPaisa: 6000, maxPaisa: 10000 })
  // Only one zone left on: a range of one price.
  const one = { ...delivery, zones: [delivery.zones[1]] }
  assert.deepEqual(deliveryWords(one), { kind: 'range', minPaisa: 10000, maxPaisa: 10000 })
  assert.equal(deliveryWords({ ...delivery, zones: [] }), undefined)
})

test('deliveryText says each case in one line', () => {
  assert.equal(deliveryText({ kind: 'standard', insidePaisa: 6000, outsidePaisa: 10000 }), '৳60 inside Dhaka, ৳100 outside')
  assert.equal(deliveryText({ kind: 'range', minPaisa: 6000, maxPaisa: 10000 }), '৳60 to ৳100, by district')
  assert.equal(deliveryText({ kind: 'range', minPaisa: 10000, maxPaisa: 10000 }), '৳100 everywhere')
})
