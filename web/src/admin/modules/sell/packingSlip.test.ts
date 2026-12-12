import assert from 'node:assert/strict'
import { test } from 'node:test'
import { packingSlip } from './packingSlip.ts'
import type { AdminOrder } from '../../core/types.ts'

const order = {
  orderNumber: 'DRK-7K3Q9P',
  customer: { name: 'Buyer', phone: '01712345678', email: null },
  delivery: { district: 'Dhaka', districtArea: 'Dhaka city', area: 'Mirpur 10', address: 'House 1, Road 2', courierNote: '', zoneCode: 'INSIDE_DHAKA' },
  gift: { isGift: false, receiverName: null, receiverPhone: null, note: '', hidePrices: false },
  items: [{ productName: 'Sleeves', variantLabel: 'Box of 100', qty: 2, lineTotalPaisa: 70000 }],
  totalPaisa: 76000,
} as unknown as AdminOrder

test('a normal order goes to the buyer, with prices', () => {
  const slip = packingSlip(order)
  assert.deepEqual(slip.shipTo, { name: 'Buyer', phone: '01712345678' })
  assert.deepEqual(slip.address, ['House 1, Road 2', 'Mirpur 10, Dhaka city, Dhaka'])
  assert.equal(slip.totalPaisa, 76000)
  assert.equal(slip.lines[0].totalPaisa, 70000)
})

test('a gift goes to the receiver and shows its note', () => {
  const slip = packingSlip({ ...order, gift: { isGift: true, receiverName: 'Friend', receiverPhone: '01812345678', note: 'Happy birthday', hidePrices: false } })
  assert.deepEqual(slip.shipTo, { name: 'Friend', phone: '01812345678' })
  assert.equal(slip.giftNote, 'Happy birthday')
  assert.equal(slip.totalPaisa, 76000)
})

test('hide prices leaves every amount off the paper', () => {
  const slip = packingSlip({ ...order, gift: { isGift: true, receiverName: 'Friend', receiverPhone: null, note: '', hidePrices: true } })
  assert.equal(slip.totalPaisa, null)
  assert.ok(slip.lines.every((line) => line.totalPaisa === null))
  assert.ok(!JSON.stringify(slip).includes('76000'))
  assert.ok(!JSON.stringify(slip).includes('70000'))
})

test('a gift with no receiver phone falls back to the buyer', () => {
  const slip = packingSlip({ ...order, gift: { isGift: true, receiverName: null, receiverPhone: null, note: '', hidePrices: false } })
  assert.deepEqual(slip.shipTo, { name: 'Buyer', phone: '01712345678' })
})
