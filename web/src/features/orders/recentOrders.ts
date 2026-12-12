// Orders placed in this browser (docs/blueprint.md, part 2, rule 7): only
// the order number, the secret track token and the last status the buyer
// saw, never a name, phone or address. The track page uses them to find the
// order without typing and to show what changed.

import type { OrderStatus } from '../../lib/types'

export type RecentOrder = {
  orderNumber: string
  token: string
  placedAt: string // ISO date
  seenStatus?: OrderStatus // missing = only seen when placed
}

const STORAGE_KEY = 'drakon.orders.v1'
const MAX_REMEMBERED = 10

export function loadRecentOrders(): RecentOrder[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const data: unknown = JSON.parse(raw)
    if (!Array.isArray(data)) return []
    return data.filter(isRecentOrder)
  } catch {
    return []
  }
}

export function rememberOrder(order: RecentOrder): void {
  const others = loadRecentOrders().filter((o) => o.orderNumber !== order.orderNumber)
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([order, ...others].slice(0, MAX_REMEMBERED)))
  } catch {
    // Private mode or full storage: the buyer still has the number on screen.
  }
}

export function findRecentOrder(orderNumber: string): RecentOrder | undefined {
  return loadRecentOrders().find((o) => o.orderNumber === orderNumber.toUpperCase())
}

// The buyer has now seen this status, so it no longer counts as news.
export function markOrderSeen(orderNumber: string, status: OrderStatus): void {
  const saved = loadRecentOrders()
  if (!saved.some((o) => o.orderNumber === orderNumber)) return
  const updated = saved.map((o) => (o.orderNumber === orderNumber ? { ...o, seenStatus: status } : o))
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
  } catch {
    // Same as above: at worst "Updated" shows once more.
  }
}

// Did the status change since the buyer last looked?
export function isNews(order: RecentOrder, status: OrderStatus | undefined): boolean {
  return status !== undefined && status !== (order.seenStatus ?? 'PENDING')
}

function isRecentOrder(value: unknown): value is RecentOrder {
  if (typeof value !== 'object' || value === null) return false
  const o = value as Record<string, unknown>
  return typeof o.orderNumber === 'string' && typeof o.token === 'string' && typeof o.placedAt === 'string'
}

// Has any order saved in this browser changed since the buyer last saw it?
// rows: the server's current statuses (POST /api/orders/statuses). The
// header marks "Track order" when this is true (rule 7: without an email,
// the website itself tells the buyer).
export function hasNews(recent: RecentOrder[], rows: { orderNumber: string; status: OrderStatus }[]): boolean {
  return rows.some((row) => {
    const order = recent.find((r) => r.orderNumber === row.orderNumber)
    return order !== undefined && isNews(order, row.status)
  })
}

// The header's news check runs at most this often per browser: it shares
// the per-IP Track limit on the server, and many phones share one IP.
export const newsCheckEveryMs = 10 * 60_000
const NEWS_KEY = 'drakon.orderNews.v1'

type SavedNews = { at: number; rows: { orderNumber: string; status: OrderStatus }[] }

// The last statuses the header got, if they are recent enough to reuse.
export function loadRecentNews(now: number): SavedNews['rows'] | undefined {
  try {
    const raw = window.localStorage.getItem(NEWS_KEY)
    if (!raw) return undefined
    const saved = JSON.parse(raw) as SavedNews
    if (typeof saved?.at !== 'number' || !Array.isArray(saved.rows) || now - saved.at >= newsCheckEveryMs || saved.at > now) return undefined
    return saved.rows
  } catch {
    return undefined
  }
}

export function saveRecentNews(rows: SavedNews['rows'], now: number): void {
  try {
    window.localStorage.setItem(NEWS_KEY, JSON.stringify({ at: now, rows }))
  } catch {
    // Private mode: the next visit just asks again.
  }
}
