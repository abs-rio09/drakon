import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canCopyForCourier, courierText } from './courierText.ts'
import type { AdminOrder } from '../../core/types.ts'

const order = {
  orderNumber: 'DRK-7K3Q9P',
  status: 'CONFIRMED',
  customer: { name: 'Rahim Uddin', phone: '01712345678', email: null },
  delivery: { district: 'Dhaka', districtArea: 'Dhaka city', area: 'Mirpur 10', address: 'House 1, Road 2', courierNote: '', zoneCode: 'INSIDE_DHAKA' },
  gift: { isGift: false, receiverName: null, receiverPhone: null, note: '', hidePrices: false },
  items: [{ productName: 'Sleeves', variantLabel: 'Box of 100', qty: 2, lineTotalPaisa: 70000 }],
  totalPaisa: 76000,
} as unknown as AdminOrder

test('courier text: receiver, address and the cash to collect', () => {
  assert.equal(
    courierText(order),
    ['Order DRK-7K3Q9P', 'Rahim Uddin', '01712345678', 'House 1, Road 2', 'Mirpur 10, Dhaka city, Dhaka', 'Cash to collect: ৳760'].join('\n'),
  )
})

test('courier text adds the buyer\'s courier note', () => {
  const text = courierText({ ...order, delivery: { ...order.delivery, courierNote: '  Call before 5 pm ' } })
  assert.ok(text.endsWith('\nNote: Call before 5 pm'), text)
})

test('a gift goes to the receiver, and the cash amount stays even with hidden prices', () => {
  const gift = { isGift: true, receiverName: 'Karim', receiverPhone: '01812345678', note: 'Happy Eid', hidePrices: true }
  const lines = courierText({ ...order, gift }).split('\n')
  assert.equal(lines[1], 'Karim')
  assert.equal(lines[2], '01812345678')
  assert.ok(!lines.includes('Rahim Uddin'))
  assert.equal(lines.at(-1), 'Cash to collect: ৳760')
  // The gift note is for the parcel, not the courier.
  assert.ok(!lines.some((l) => l.includes('Happy Eid')))
})

test('only orders on their way to a courier get the button', () => {
  for (const status of ['CONFIRMED', 'SHIPPED']) assert.equal(canCopyForCourier({ ...order, status } as AdminOrder), true, status)
  for (const status of ['PENDING', 'DELIVERED', 'CANCELLED']) assert.equal(canCopyForCourier({ ...order, status } as AdminOrder), false, status)
})
