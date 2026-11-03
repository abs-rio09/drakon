import { orderStatuses } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { hasNews, loadRecentOrders } from './recentOrders'

const none: Promise<[]> = Promise.resolve([])

// True when an order saved in this browser has a new status the buyer has
// not seen (rule 7). One quiet request per visit, only for buyers who have
// saved orders; a failure just shows no marker. The saved list is read
// again on every render, so after Track marks an order seen the marker
// goes at the next page change.
export function useOrderNews(): boolean {
  const recent = loadRecentOrders()
  const key = recent.map((r) => r.orderNumber).join(',')
  const statuses = useApi(`order-news:${key}`, () =>
    key === '' ? none : orderStatuses(recent.map((r) => ({ orderNumber: r.orderNumber, token: r.token }))),
  )
  return statuses.data !== undefined && hasNews(recent, statuses.data)
}
