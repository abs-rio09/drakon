import type { OrderStatus } from './types'

// How each order status reads for the buyer.
export const statusLabel: Record<OrderStatus, string> = {
  PENDING: 'Placed, waiting for our call',
  CONFIRMED: 'Confirmed by phone',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}

// One word for a small space, such as the recent orders on the track page.
export const statusWord: Record<OrderStatus, string> = {
  PENDING: 'Placed',
  CONFIRMED: 'Confirmed',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}

// The word above the amount: a delivered order is already paid for.
export function totalLabel(status: OrderStatus): string {
  if (status === 'CANCELLED') return 'Order total'
  if (status === 'DELIVERED') return 'Paid on delivery'
  return 'Pay on delivery'
}

// Can the buyer still return this delivered order? `now` is passed in so the
// rule can be tested. A window of 0 days ends the moment the order arrives.
export function returnWindowOpen(returnUntil: string | null, now: Date): boolean {
  return returnUntil !== null && new Date(returnUntil).getTime() > now.getTime()
}
