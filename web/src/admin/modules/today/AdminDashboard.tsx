import { Link } from 'react-router'
import { AdminPageHeader } from '../../core/AdminLayout'
import { AdminPanel, StatTile } from '../../core/adminUi'
import { PhoneIcon } from '../../../components/icons'
import { Loaded } from '../../../components/ui/LoadState'
import { button, tapArea } from '../../../components/ui/styles'
import { getCallList, getDashboard, getLowStock } from '../../core/adminApi'
import { useAutoRefresh } from '../../core/useAutoRefresh'
import { formatPhone, telHref, timeLeft } from '../../core/format'
import type { CallListRow, Dashboard, LowStock, Milestone } from '../../core/types'
import { agoText, milestoneText } from './milestoneText'
import { formatTaka } from '../../../lib/money'
import { useApi } from '../../../lib/useApi'
import { countOf } from '../../../lib/text'

// /admin: today's call list first (the daily work), then the numbers.
export default function AdminDashboard() {
  const dashboard = useApi('admin:dashboard', getDashboard)
  const calls = useApi('admin:call-list', getCallList)
  const lowStock = useApi('admin:low-stock', getLowStock)
  // New orders and the time left to call stay current while the page is open.
  useAutoRefresh(() => {
    calls.refresh()
    dashboard.refresh()
    lowStock.refresh()
  }, 60_000)
  // ?? []: the website can deploy a minute before the API that sends this.
  const milestones = dashboard.data?.milestones ?? []

  return (
    <>
      <AdminPageHeader title="Dashboard" intro="Today’s calls first. The oldest order waits the longest." />
      <div className="flex flex-col gap-8">
        <Loaded state={calls}>{(data) => <CallList rows={data.orders} hours={data.codConfirmHours} />}</Loaded>
        {milestones.length > 0 && <Milestones rows={milestones} />}
        <Loaded state={dashboard}>{(data) => <Numbers d={data} />}</Loaded>
        <Loaded state={lowStock}>{(data) => <LowStockList data={data} />}</Loaded>
      </div>
    </>
  )
}

function CallList({ rows, hours }: { rows: CallListRow[]; hours: number }) {
  return (
    <AdminPanel id="calls-h" title="To call today" aside={`Unconfirmed orders cancel after ${countOf(hours, 'hour')}`}>
      {rows.length === 0 ? (
        <p className="text-body text-ink-muted">Nobody is waiting for a call. Well done.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-line">
          {rows.map((o) => {
            const left = timeLeft(o.cancelsAt)
            return (
              <li key={o.orderNumber} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="flex flex-wrap items-baseline gap-x-3">
                    <Link to={`/admin/orders/${o.orderNumber}`} className={tapArea + ' text-body font-medium text-ink-strong underline-offset-4 hover:underline'}>
                      {o.orderNumber}
                    </Link>
                    <span className={'text-caption ' + (left.urgent ? 'text-accent-text' : 'text-ink-subtle')}>{left.text}</span>
                  </span>
                  <span className="text-label font-normal text-ink-muted wrap-anywhere">
                    {o.name} · {o.district} · {formatTaka(o.totalPaisa)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-3">
                  <a href={telHref(o.phone)} className={button('secondary') + ' tabular-nums'}>
                    <PhoneIcon size={14} />
                    {formatPhone(o.phone)}
                  </a>
                  <Link to={`/admin/orders/${o.orderNumber}`} className={button('secondary')}>
                    Open
                  </Link>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </AdminPanel>
  )
}

// Coming soon products that passed 25/50/75/100 % of their interest goal in
// the last 14 days. Shown only when there is one, so the page stays short.
function Milestones({ rows }: { rows: Milestone[] }) {
  return (
    <AdminPanel id="milestones-h" title="Interest milestones" aside="Last 14 days">
      <ul className="flex flex-col divide-y divide-line">
        {rows.map((m) => (
          <li key={`${m.productId}-${m.goal}-${m.percent}`} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
            <span className="text-body text-ink-muted">
              <Link to={`/admin/products/${m.productId}`} className={tapArea + ' font-medium text-ink-strong underline-offset-4 hover:underline'}>
                {m.name}
              </Link>{' '}
              {milestoneText(m)}
            </span>
            <span className="text-caption text-ink-subtle">{agoText(m.reachedAt)}</span>
          </li>
        ))}
      </ul>
    </AdminPanel>
  )
}

// Options running out, so a restock is not noticed only after buyers are refused.
function LowStockList({ data }: { data: LowStock }) {
  return (
    <AdminPanel id="low-h" title="Running low" aside={`${data.threshold} or fewer left`}>
      {data.variants.length === 0 ? (
        <p className="text-body text-ink-muted">Nothing is running low.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {data.variants.map((v) => (
            <li key={v.variantId} className="flex items-baseline justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <span className="flex min-w-0 flex-col">
                <Link to={`/admin/products/${v.productId}`} className={tapArea + ' text-body text-ink-strong underline-offset-4 hover:underline'}>
                  {v.productName}
                </Link>
                <span className="text-caption text-ink-subtle">
                  {v.name}
                  {v.isLimited ? ', limited run' : ''}
                </span>
              </span>
              <span className={'text-body tabular-nums ' + (v.stock === 0 ? 'text-accent-text' : 'text-ink-strong')}>
                {v.stock === 0 ? 'None left' : `${v.stock} left`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </AdminPanel>
  )
}

function Numbers({ d }: { d: Dashboard }) {
  return (
    <>
      <section aria-labelledby="orders-h" className="flex flex-col gap-4">
        <h2 id="orders-h" className="text-title text-ink-strong">
          Orders now
        </h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatTile label="Pending call" value={String(d.counts.PENDING)} to="/admin/orders?status=PENDING" />
          <StatTile label="Confirmed, to ship" value={String(d.counts.CONFIRMED)} to="/admin/orders?status=CONFIRMED" />
          <StatTile label="On the way" value={String(d.counts.SHIPPED)} to="/admin/orders?status=SHIPPED" />
          <StatTile label="Placed today" value={String(d.placedToday.orders)} hint={formatTaka(d.placedToday.totalPaisa)} />
        </div>
      </section>
      <section aria-labelledby="sales-h" className="flex flex-col gap-4">
        <h2 id="sales-h" className="text-title text-ink-strong">
          Sales (cash collected)
        </h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatTile
            label="Today"
            value={formatTaka(d.deliveredToday.totalPaisa)}
            hint={`${d.deliveredToday.orders} delivered`}
          />
          <StatTile
            label="Last 7 days"
            value={formatTaka(d.deliveredLast7Days.totalPaisa)}
            hint={`${d.deliveredLast7Days.orders} delivered`}
          />
        </div>
      </section>
    </>
  )
}
