import { Link } from 'react-router'
import { AdminPageHeader } from '../../core/AdminLayout'
import { AdminPanel, StatTile } from '../../core/adminUi'
import { PhoneIcon } from '../../../components/icons'
import { Loaded } from '../../../components/ui/LoadState'
import { button, tapArea } from '../../../components/ui/styles'
import { getCallList, getToday } from '../../core/adminApi'
import { useAutoRefresh } from '../../core/useAutoRefresh'
import { formatPhone, telHref, timeLeft } from '../../core/format'
import type { CallListRow, Dashboard, LowStock } from '../../core/types'
import { AiBrief } from './AiBrief'
import { inboxItems, type InboxItem } from './inbox'
import { formatTaka } from '../../../lib/money'
import { useApi } from '../../../lib/useApi'
import { countOf } from '../../../lib/text'

// /admin: the Today inbox (admin plan A4). What needs you now, hot lines
// first; then today's call list, the numbers and what is running low.
export default function AdminToday() {
  const today = useApi('admin:today', getToday)
  const calls = useApi('admin:call-list', getCallList)
  // New orders and the time left to call stay current while the page is open.
  useAutoRefresh(() => {
    today.refresh()
    calls.refresh()
  }, 60_000)

  return (
    <>
      <AdminPageHeader title="Today" intro="What needs you now, the most urgent first." />
      <div className="flex flex-col gap-8">
        <Loaded state={today}>{(data) => <Inbox items={inboxItems(data)} />}</Loaded>
        <AiBrief />
        <Loaded state={calls}>{(data) => <CallList rows={data.orders} hours={data.codConfirmHours} />}</Loaded>
        {today.data && <Numbers d={today.data.numbers} />}
        {today.data && <LowStockList data={today.data.lowStock} />}
      </div>
    </>
  )
}

function Inbox({ items }: { items: InboxItem[] }) {
  return (
    <AdminPanel id="inbox-h" title="Needs you">
      {items.length === 0 ? (
        <p className="text-body text-ink-muted">Nothing needs you right now.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {items.map((i) => {
            const body = (
              <>
                <span
                  aria-hidden="true"
                  className={'mt-2 size-2 shrink-0 rounded-full ' + (i.hot ? 'bg-accent-text' : 'bg-ink-subtle')}
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-body text-ink-strong underline-offset-4 group-hover:underline">
                    {i.hot && <span className="sr-only">Urgent: </span>}
                    {i.title}
                  </span>
                  <span className="text-caption text-ink-subtle">{i.detail}</span>
                </span>
              </>
            )
            const cls = 'group flex min-h-11 items-start gap-3 py-3'
            return (
              <li key={i.key}>
                {i.to.startsWith('#') ? (
                  <a href={i.to} className={cls}>
                    {body}
                  </a>
                ) : (
                  <Link to={i.to} className={cls}>
                    {body}
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </AdminPanel>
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
