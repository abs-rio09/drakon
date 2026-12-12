// The lines the owner pastes into a courier's booking form (Steadfast,
// Pathao, RedX...): who receives it, where, and how much cash to collect.
// The same receiver and address as the packing slip. The cash amount is
// always there, even for a gift with hidden prices: the courier must know
// what to collect (the prices stay off the paper in the parcel).
import { formatTaka } from '../../../lib/money.ts'
import { packingSlip } from './packingSlip.ts'
import type { AdminOrder } from '../../core/types'

export function courierText(o: AdminOrder): string {
  const slip = packingSlip(o)
  const lines = [
    `Order ${o.orderNumber}`,
    slip.shipTo.name,
    slip.shipTo.phone,
    ...slip.address.filter((part) => part !== ''),
    `Cash to collect: ${formatTaka(o.totalPaisa)}`,
  ]
  if (o.delivery.courierNote.trim() !== '') lines.push(`Note: ${o.delivery.courierNote.trim()}`)
  return lines.join('\n')
}

// The button is for orders on their way to a courier: confirmed, or
// shipped (to book again after a failed pickup).
export function canCopyForCourier(o: AdminOrder): boolean {
  return o.status === 'CONFIRMED' || o.status === 'SHIPPED'
}
