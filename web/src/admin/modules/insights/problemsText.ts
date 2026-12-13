// Words for the admin Problems page. Pure logic, tested in problemsText.test.ts.
import type { CustomerReport, SiteError } from '../../core/types'

export const topicLabels: Record<CustomerReport['topic'], string> = {
  order: 'Order',
  delivery: 'Delivery',
  product: 'Product',
  website: 'Website',
  other: 'Other',
}

export const statusLabels: Record<CustomerReport['status'], string> = {
  NEW: 'New',
  SEEN: 'Seen',
  DONE: 'Done',
}

// Where an error happened, for a person: "Browser · /cart", "API · POST /api/orders".
export function errorPlace(e: Pick<SiteError, 'source' | 'place'>): string {
  const where = e.place === '?' ? 'unknown page' : e.place || 'unknown page'
  return (e.source === 'web' ? 'Browser' : 'API') + ' · ' + where
}

// How bad the database round trip looks. Neon wakes up from sleep in a
// second or two, so only a slow answer on an awake database is worth a word.
export function databaseWord(ms: number): string {
  if (ms < 300) return 'Fast'
  if (ms < 1500) return 'Slow'
  return 'Very slow (maybe just woke up)'
}
