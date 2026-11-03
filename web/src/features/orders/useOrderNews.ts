import { orderStatuses } from '../../lib/api'
import { useApi } from '../../lib/useApi'
import { hasNews, loadRecentNews, loadRecentOrders, saveRecentNews } from './recentOrders'

// True when an order saved in this browser has a new status the buyer has
// not seen (rule 7). Only buyers with saved orders ask, at most once every
// 10 minutes per browser (newsCheckEveryMs: it shares the per-IP Track
// limit); a failure just shows no marker. The saved list is read again on
// every render, so after Track marks an order seen the marker goes at the
// next page change.
export function useOrderNews(): boolean {
  const recent = loadRecentOrders()
  const key = recent.map((r) => r.orderNumber).join(',')
  const statuses = useApi(`order-news:${key}`, async () => {
    if (key === '') return []
    const saved = loadRecentNews(Date.now())
    if (saved) return saved
    const rows = await orderStatuses(recent.map((r) => ({ orderNumber: r.orderNumber, token: r.token })))
    saveRecentNews(rows, Date.now())
    return rows
  })
  return statuses.data !== undefined && hasNews(recent, statuses.data)
}
