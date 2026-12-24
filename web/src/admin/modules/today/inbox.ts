// The Today inbox lines, built from GET /api/admin/today. Pure logic (no
// React), checked by inbox.test.ts. Hot lines (something is waiting on the
// owner, or money/stock is at risk) come first; the rest keep this order.
import { timeLeft } from '../../core/format.ts'
import type { Today } from '../../core/types'
import { countOf } from '../../../lib/text.ts'
import { agoText, milestoneText } from './milestoneText.ts'

export type InboxItem = {
  key: string
  hot: boolean
  title: string
  detail: string
  to: string
}

export function inboxItems(t: Today, now = Date.now()): InboxItem[] {
  const items: InboxItem[] = []
  const pending = t.numbers.counts.PENDING
  if (pending > 0) {
    items.push({
      key: 'calls',
      hot: true,
      title: `${countOf(pending, 'order')} to call`,
      detail: t.firstCancelsAt
        ? `The oldest one: ${timeLeft(t.firstCancelsAt, now).text.toLowerCase()}.`
        : `Unconfirmed orders cancel after ${countOf(t.codConfirmHours, 'hour')}.`,
      to: '#calls-h',
    })
  }
  for (const g of t.goalsReached) {
    items.push({
      key: `goal-${g.id}`,
      hot: true,
      title: `${g.name} reached its goal`,
      detail: `${g.interested} of ${g.goal} interested. Time to make the first batch.`,
      to: `/admin/launch/${g.id}`,
    })
  }
  const none = t.lowStock.variants.filter((v) => v.stock === 0).length
  const low = t.lowStock.variants.length - none
  if (none > 0) {
    items.push({
      key: 'none-left',
      hot: true,
      title: `${countOf(none, 'option')} with none left`,
      detail: 'Buyers cannot order these. Restock them or turn them off.',
      to: '#low-h',
    })
  }
  const reviews = t.reviewsWaiting ?? 0
  if (reviews > 0) {
    items.push({
      key: 'reviews',
      hot: true,
      title: `${countOf(reviews, 'review')} to approve`,
      detail: 'Visitors see a comment only after you make it public.',
      to: '/admin/reviews',
    })
  }
  const toShip = t.numbers.counts.CONFIRMED
  if (toShip > 0) {
    items.push({
      key: 'ship',
      hot: false,
      title: `${countOf(toShip, 'order')} to pack and ship`,
      detail: 'Confirmed by phone and waiting for the courier.',
      to: '/admin/orders?status=CONFIRMED',
    })
  }
  if (low > 0) {
    items.push({
      key: 'low',
      hot: false,
      title: `${countOf(low, 'option')} running low`,
      detail: `${countOf(t.lowStock.threshold, 'piece')} or fewer left.`,
      to: '#low-h',
    })
  }
  if (t.comingSoon > 0 && t.goalsReached.length < t.comingSoon) {
    const waiting = t.comingSoon - t.goalsReached.length
    items.push({
      key: 'race',
      hot: false,
      title: `${countOf(waiting, 'product')} still collecting interest`,
      detail: 'See which one is closest to its goal.',
      to: '/admin/launch',
    })
  }
  // Interest milestones the hourly sweep found (25/50/75/100 %), newest
  // first. A product whose goal is reached right now already has a hot line.
  const reached = new Set(t.goalsReached.map((g) => g.id))
  for (const m of t.milestones ?? []) {
    if (reached.has(m.productId)) continue
    const [what] = milestoneText(m).split(':')
    items.push({
      key: `milestone-${m.productId}-${m.goal}-${m.percent}`,
      hot: false,
      title: `${m.name} ${what}`,
      detail: `${m.interested} of ${m.goal} interested · ${agoText(m.reachedAt, now)}`,
      to: `/admin/launch/${m.productId}`,
    })
  }
  return [...items.filter((i) => i.hot), ...items.filter((i) => !i.hot)]
}
