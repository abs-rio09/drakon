// Turns audit log rows (GET /api/admin/activity) into plain sentences for
// the Activity page and the History panels. Pure logic, tested in
// activityText.test.ts (no React here).
import { formatTaka } from '../../lib/money.ts'
import type { ActivityEntry } from './types'

// What each admin change route did, in words. activityText.test.ts reads the
// Go route table and fails if a change route has no sentence here.
export const actionNames: Record<string, string> = {
  'PUT /api/admin/settings': 'Changed settings',
  'POST /api/admin/orders/{number}/status': 'Moved an order',
  'PUT /api/admin/orders/{number}/note': 'Edited an order note',
  'POST /api/admin/orders/{number}/returns': 'Recorded a return',
  'POST /api/admin/blocked-phones': 'Blocked a phone number',
  'POST /api/admin/blocked-phones/unblock': 'Unblocked a phone number',
  'POST /api/admin/products': 'Created a product',
  'PUT /api/admin/products/{id}': 'Edited a product',
  'POST /api/admin/products/{id}/publish': 'Published a product',
  'POST /api/admin/products/{id}/coming-soon': 'Showed a product as Coming soon',
  'POST /api/admin/products/{id}/hide': 'Hid a Coming soon product',
  'PUT /api/admin/products/{id}/interest-goal': 'Changed an interest goal',
  'POST /api/admin/products/{id}/start-batch': 'Started the first batch (Coming soon → on sale)',
  'POST /api/admin/products/{id}/archive': 'Archived a product',
  'POST /api/admin/products/{id}/reactivate': 'Brought a product back on sale',
  'POST /api/admin/products/{id}/variants': 'Added a variant',
  'PUT /api/admin/variants/{id}': 'Edited a variant',
  'POST /api/admin/variants/{id}/stock': 'Changed stock',
  'POST /api/admin/variants/{id}/price-fix': 'Fixed a price',
  'POST /api/admin/products/{id}/images': 'Added a photo',
  'PUT /api/admin/products/{id}/images/order': 'Reordered photos',
  'PUT /api/admin/images/{id}': 'Edited a photo',
  'DELETE /api/admin/images/{id}': 'Removed a photo',
  'POST /api/admin/categories': 'Added a category',
  'PUT /api/admin/categories/order': 'Reordered categories',
  'PUT /api/admin/categories/{id}': 'Edited a category',
  'POST /api/admin/delivery/zones': 'Added a delivery zone',
  'PUT /api/admin/delivery/zones/{id}': 'Edited a delivery zone',
  'POST /api/admin/delivery/areas': 'Added a delivery area',
  'PUT /api/admin/delivery/areas/{id}': 'Edited a delivery area',
  'POST /api/admin/delivery/suggestions': 'Added an area suggestion',
  'PUT /api/admin/delivery/suggestions/{id}': 'Edited an area suggestion',
  'PUT /api/admin/reports/{id}': 'Updated a customer report',
  'PUT /api/admin/reviews/{id}': 'Showed or hid a review',
  'POST /api/admin/agent/ask': 'Asked the AI Advisor',
  'POST /api/admin/agent/brief': 'Asked for the AI brief',
  'PUT /api/admin/agent/suggestions/{id}': 'Answered an AI suggestion',
}

export function actionName(action: string): string {
  return actionNames[action] ?? action
}

const tableNames: Record<string, string> = {
  orders: 'Order',
  order_items: 'Order line',
  payments: 'Payment',
  returns: 'Return',
  return_items: 'Returned item',
  blocked_phones: 'Blocked phone',
  categories: 'Category',
  products: 'Product',
  product_details: 'Product detail',
  product_images: 'Photo',
  product_variants: 'Variant',
  product_interests: 'Interest sign-up',
  settings: 'Setting',
  delivery_zones: 'Delivery zone',
  delivery_areas: 'Delivery area',
  area_suggestions: 'Area suggestion',
  customer_reports: 'Customer report',
  product_reviews: 'Review',
  agent_suggestions: 'AI suggestion',
}

// The filter choices on the Activity page, in this order.
export const activityTables = Object.keys(tableNames)

export function tableName(table: string): string {
  return tableNames[table] ?? table
}

// "price_paisa" -> "price", "is_active" -> "on", "free_over_paisa" -> "free over".
export function fieldName(column: string): string {
  if (column === 'is_active') return 'on'
  return column.replace(/_paisa$/, '').replaceAll('_', ' ')
}

const maxText = 80

// One value as short text. Money columns (*_paisa) through formatTaka.
export function valueText(column: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return 'empty'
  if (typeof v === 'boolean') return v ? 'yes' : 'no'
  if (typeof v === 'number' && column.endsWith('_paisa')) return formatTaka(v)
  const text = typeof v === 'string' ? v : JSON.stringify(v)
  return text.length > maxText ? text.slice(0, maxText - 1) + '…' : text
}

export type ChangeLine = { field: string; from?: string; to?: string }

// Columns that say nothing to a person reading the log.
const quiet = new Set(['id', 'created_at', 'updated_at', 'sort_order', 'currency'])
const maxLines = 8

// The lines under one row: "price: ৳1,600 → ৳1,700". For an added or
// removed row, its main fields (at most 8).
export function changeLines(e: ActivityEntry): ChangeLine[] {
  if (e.op === 'UPDATE') {
    return Object.keys(e.after ?? {}).map((k) => ({
      field: fieldName(k),
      from: valueText(k, e.before?.[k]),
      to: valueText(k, e.after?.[k]),
    }))
  }
  const row = (e.op === 'INSERT' ? e.after : e.before) ?? {}
  return Object.keys(row)
    .filter((k) => !quiet.has(k) && !k.endsWith('_id') && row[k] !== null && row[k] !== '')
    .slice(0, maxLines)
    .map((k) => (e.op === 'INSERT' ? { field: fieldName(k), to: valueText(k, row[k]) } : { field: fieldName(k), from: valueText(k, row[k]) }))
}

// "Variant M · price" style heading for one row.
export function rowTitle(e: ActivityEntry): string {
  const what = tableName(e.targetTable)
  const verb = e.op === 'INSERT' ? 'added' : e.op === 'DELETE' ? 'removed' : ''
  const label = e.targetLabel && e.targetLabel !== e.targetId ? e.targetLabel : e.targetLabel || '#' + e.targetId
  return [what, label, verb].filter(Boolean).join(' · ')
}

export type ActivityGroup = { requestId: string; at: string; action: string; entries: ActivityEntry[] }

// One admin action can change many rows (a new product: product, details,
// photos). Rows next to each other with the same request id become one group.
export function groupByRequest(entries: ActivityEntry[]): ActivityGroup[] {
  const groups: ActivityGroup[] = []
  for (const e of entries) {
    const last = groups[groups.length - 1]
    if (last && last.requestId === e.requestId) last.entries.push(e)
    else groups.push({ requestId: e.requestId, at: e.at, action: e.action, entries: [e] })
  }
  return groups
}
